/*
 * Watch.tsx — the watch page (/watch/:id), where a video plays.
 *
 * Fetches everything about the video in one call (GET /api/videos/:id) and
 * lays out:
 *   - the player itself (features/player/Player.tsx)
 *   - title, channel, and buttons: mark watched, queue, save to playlist,
 *     download (features/downloads/DownloadDialog.tsx), open on YouTube
 *   - the description with clickable links and timestamps (linkify.tsx),
 *     and the chapter list, which follows playback
 *   - a side column with the queue or playlist box and "More from" the channel
 * It also decides what plays next. The address says how the video was
 * opened: ?queue=1 plays through the queue (features/queue/queue-context.tsx, applying
 * the "when moving on" setting), ?list=<id> through a playlist
 * (features/playlists/playlist-playback.ts), and otherwise autoplay moves on to the channel's
 * next video if that setting is on. Progress is saved as it plays. A video
 * saved to the browser cache (features/downloads/offline.ts) plays from there instead of
 * streaming.
 */

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Player, type PlayerHandle } from '../player/Player';
import { SaveToPlaylist } from '../playlists/SaveToPlaylist';
import { DownloadDialog } from '../downloads/DownloadDialog';
import { VideoMetadataEditor } from '../library/VideoMetadataDialog';
import { usePlaylistPlayback } from '../playlists/playlist-playback';
import { EmptyState, Spinner } from '../../shared/ui/Common';
import { useApp } from '../auth/app-context';
import { useVisibleSections } from '../auth/useVisibleSections';
import { chapterOwning, uniqueChapters } from '../../shared/utils/chapters';
import { formatBytes, formatDuration, shortSide } from '../../shared/utils/format';
import { useI18n } from '../../shared/i18n';
import { WatchChapters } from './components/WatchChapters';
import { WatchSidebar } from './components/WatchSidebar';
import { WatchVideoDetails } from './components/WatchVideoDetails';
import { useWatchNavigation } from './hooks/useWatchNavigation';
import { useWatchOfflineVideo } from './hooks/useWatchOfflineVideo';
import { useWatchVideoData } from './hooks/useWatchVideoData';

export function Watch() {
  const { t } = useI18n();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  // Held in app state so the shell can collapse its nav to match.
  const { theater, toggleTheater, settings, dataSaver, user } = useApp();
  const { shorts: shortsVisible } = useVisibleSections();
  const playerRef = useRef<PlayerHandle>(null);
  /** Coarse playback position, so the chapter list can follow along. */
  const [currentTime, setCurrentTime] = useState(0);
  // How the video was opened: from the queue, from a playlist, or on its own.
  const [params] = useSearchParams();
  const regularPlayer = params.get('regular') === '1';
  const playingQueue = params.get('queue') === '1';
  const listParam = params.get('list');
  const listId = !playingQueue && listParam && /^\d+$/.test(listParam) ? Number(listParam) : null;
  const list = usePlaylistPlayback(listId);
  const playingList = listId !== null && list.playlist !== null;
  const [listPanelOpen, setListPanelOpen] = useState(true);
  const [saveOpen, setSaveOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [metadataOpen, setMetadataOpen] = useState(false);

  const userId = user?.id ?? null;
  const { saved, device, downloadTask } = useWatchOfflineVideo(id, userId);
  // Remembered, so the box stays open as the queue moves from video to video.
  const [panelOpen, setPanelOpen] = useState(() => {
    try {
      return localStorage.getItem('ytm-queue-panel') === '1';
    } catch {
      return false;
    }
  });
  const setPanel = (open: boolean) => {
    setPanelOpen(open);
    try {
      localStorage.setItem('ytm-queue-panel', open ? '1' : '0');
    } catch {
      /* private browsing */
    }
  };

  const shortsRevision = settings ? `${settings.shorts.autoClassifyVertical}:${settings.shorts.autoClassifyDuration}:${settings.shorts.maxDurationSeconds}` : undefined;
  const { data, setData, error, watched, setWatched, onProgress, toggleWatched } = useWatchVideoData(id, setExpanded, shortsRevision);
  useEffect(() => {
    if (shortsVisible && data?.video.isShort && !regularPlayer) navigate(`/shorts?video=${encodeURIComponent(data.video.id)}`, { replace: true });
  }, [data?.video.id, data?.video.isShort, navigate, regularPlayer, shortsVisible]);
  const { playOrder, addToQueue, contains, listPrevious, listNext, previousVideo, nextVideo, onEnded, goPrevious, goNext } = useWatchNavigation({
    id, data, settings, navigate, playerRef, playingQueue, listId, list, playingList, setWatched,
  });

  if (error) {
    return <EmptyState title={t('watch.unavailable')} message={error} />;
  }
  if (!data) return <Spinner center />;

  const { video, playback, upNext } = data;
  const inQueue = contains(video.id);
  // Playing from the queue keeps the box available even once this video has
  // been taken off it.
  const showPanel = panelOpen && (inQueue || playingQueue) && playOrder.length > 0;
  const resumeAt =
    video.progress.position > (playback.resumeThresholdSeconds ?? 15) && !video.progress.watched
      ? video.progress.position
      : 0;

  // The technical line in the description box: quality, codec, size, length.
  const sourceQuality = shortSide(video.width, video.height);
  const details = [
    sourceQuality ? t('watch.sourceQuality', { quality: sourceQuality }) : null,
    video.vcodec ? video.vcodec.toUpperCase() : null,
    video.size ? formatBytes(video.size) : null,
    video.duration ? formatDuration(video.duration) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // The player, playing at the queue's or playlist's quality when there is one.
  const player = (
    <Player
      ref={playerRef}
      key={video.id}
      video={video}
      playback={playback}
      startAt={resumeAt}
      onProgress={onProgress}
      onEnded={onEnded}
      theater={theater}
      onToggleTheater={toggleTheater}
      trackButtons={playingQueue || playingList}
      forcedQuality={
        playingQueue
          ? (settings?.playback.queueQuality ?? 'auto')
          : playingList && list.playlist && list.playlist.quality !== 'auto'
            ? list.playlist.quality
            : undefined
      }
      dataSaver={dataSaver}
      onPrevious={(playingList ? listPrevious : previousVideo) ? goPrevious : undefined}
      onNext={(playingList ? listNext : nextVideo) ? goNext : undefined}
      onTime={video.chapters.length ? setCurrentTime : undefined}
      offline={device ?? null}
    />
  );

  // Listed once each, with one highlighted even where chapters overlap — the
  // same one the progress bar shows.
  const chapterList = uniqueChapters(video.chapters);
  const activeChapter = chapterOwning(chapterList, currentTime);

  // youtube.com bounces phones to m.youtube.com anyway, but linking there
  // directly skips the redirect on a touch device.
  const youtubeUrl = video.youtubeId
    ? `https://${window.matchMedia('(pointer: coarse)').matches ? 'm' : 'www'}.youtube.com/watch?v=${video.youtubeId}`
    : null;
  const sourceUrl = video.sourceUrl ?? youtubeUrl;

  return (
    <div className={theater ? 'watch theater' : 'watch'}>
      <div className="watch-main">
        {/* This wrapper always exists: swapping it in and out would remount the
            player and restart the video. */}
        <div className={theater ? 'theater-stage' : undefined}>
          {device === undefined ? (
            <div className="player" aria-hidden="true" style={{ display: 'grid', placeItems: 'center' }}>
              <Spinner />
            </div>
          ) : (
            player
          )}
        </div>

        {metadataOpen && user?.isAdmin ? (
          <VideoMetadataEditor
            video={video}
            actors={data.actors}
            producers={data.producers}
            tags={data.tags}
            details={details}
            onChanged={(updated, actors, producers, tags) => setData((current) => current ? { ...current, video: updated, actors, producers, tags } : current)}
            onCancel={() => setMetadataOpen(false)}
          />
        ) : (
          <WatchVideoDetails
            video={video} channelAccessible={data.channelAccessible} producers={data.producers} actors={data.actors} tags={data.tags}
            details={details} userIsAdmin={user?.isAdmin} metadataOpen={metadataOpen} watched={watched}
            inQueue={inQueue} panelOpen={panelOpen} saved={saved} downloadTask={downloadTask} sourceUrl={sourceUrl} expanded={expanded}
            onToggleMetadata={() => setMetadataOpen((open) => !open)} onToggleWatched={() => void toggleWatched()}
            onTogglePanel={() => setPanel(!panelOpen)} onAddToQueue={() => void addToQueue(video.id)}
            onOpenSave={() => setSaveOpen(true)} onOpenDownload={() => setDownloadOpen(true)}
            onExpandedChange={() => setExpanded((value) => !value)} onSeek={(seconds) => playerRef.current?.seekTo(seconds)}
          />
        )}

        <WatchChapters chapters={chapterList} activeChapter={activeChapter} onSeek={(seconds) => playerRef.current?.seekTo(seconds)} />
      </div>

      {saveOpen ? <SaveToPlaylist videoId={video.id} onClose={() => setSaveOpen(false)} /> : null}
      {downloadOpen && user ? (
        <DownloadDialog data={data} userId={user.id} saved={saved} onClose={() => setDownloadOpen(false)} />
      ) : null}

      <WatchSidebar
        video={video}
        upNext={upNext}
        playingList={playingList}
        listPanelOpen={listPanelOpen}
        list={list}
        showQueue={showPanel}
        onCloseList={() => setListPanelOpen(false)}
        onCloseQueue={() => setPanel(false)}
      />
    </div>
  );
}

import { Link } from 'react-router-dom';
import type { DownloadTask } from '../../downloads/offline';
import type { WatchPayload } from '../../../shared/api/types';
import { urls } from '../../../shared/api/types';
import { formatDate } from '../../../shared/utils/format';
import {
  IconCheck,
  IconDownload,
  IconEdit,
  IconEye,
  IconEyeOff,
  IconPlaylistAdd,
  IconQueue,
  IconYouTube,
} from '../../../shared/ui/Icons';
import { linkify } from '../linkify';
import { useI18n } from '../../../shared/i18n';
import { useVisibleSections } from '../../auth/useVisibleSections';

interface WatchVideoDetailsProps {
  video: WatchPayload['video'];
  channelAccessible: boolean | undefined;
  producers: WatchPayload['producers'];
  actors: WatchPayload['actors'];
  tags: WatchPayload['tags'];
  details: string;
  userIsAdmin: boolean | undefined;
  metadataOpen: boolean;
  watched: boolean;
  inQueue: boolean;
  panelOpen: boolean;
  saved: unknown;
  downloadTask: DownloadTask | null;
  sourceUrl: string | null;
  expanded: boolean;
  onToggleMetadata: () => void;
  onToggleWatched: () => void;
  onTogglePanel: () => void;
  onAddToQueue: () => void;
  onOpenSave: () => void;
  onOpenDownload: () => void;
  onExpandedChange: () => void;
  onSeek: (seconds: number) => void;
}

/** The title, channel identity, actions and descriptive metadata under the player. */
export function WatchVideoDetails({
  video,
  channelAccessible,
  producers,
  actors,
  tags,
  details,
  userIsAdmin,
  metadataOpen,
  watched,
  inQueue,
  panelOpen,
  saved,
  downloadTask,
  sourceUrl,
  expanded,
  onToggleMetadata,
  onToggleWatched,
  onTogglePanel,
  onAddToQueue,
  onOpenSave,
  onOpenDownload,
  onExpandedChange,
  onSeek,
}: WatchVideoDetailsProps) {
  const { t } = useI18n();
  const visible = useVisibleSections();
  const channel = (
    <>
      <img
        src={urls.channelArt(video.channelId, 'poster', 160)}
        alt=""
        onError={(event) => {
          (event.currentTarget as HTMLImageElement).style.visibility = 'hidden';
        }}
      />
      <div>
        <div className="name">{video.channelTitle}</div>
        <div className="count">{formatDate(video.aired)}</div>
      </div>
    </>
  );

  return (
    <>
      <h1 className="watch-title">{video.title}</h1>

      {/* Channel, then the action buttons */}
      <div className="watch-meta">
        {/* A playlist can let someone play a video from a channel they have no access to. */}
        {visible.channels ? (channelAccessible === false ? (
          <div className="watch-channel">{channel}</div>
        ) : (
          <Link className="watch-channel" to={`/channel/${video.channelId}`}>
            {channel}
          </Link>
        )) : null}

        <div className="watch-actions">
          {userIsAdmin ? (
            <button className={metadataOpen ? 'btn btn-on' : 'btn'} onClick={onToggleMetadata} title={t('watch.editNfo')} aria-expanded={metadataOpen}>
              <IconEdit />
              {metadataOpen ? t('watch.closeEditor') : t('watch.editMetadata')}
            </button>
          ) : null}
          <button className="btn" onClick={onToggleWatched}>
            {watched ? <IconEyeOff /> : <IconEye />}
            {watched ? t('watch.markUnwatched') : t('watch.markWatched')}
          </button>

          {inQueue ? (
            <button className={panelOpen ? 'btn btn-on' : 'btn'} onClick={onTogglePanel} aria-expanded={panelOpen} title={panelOpen ? t('watch.hideQueue') : t('watch.showQueue')}>
              <IconQueue />
              {t('watch.inQueue')}
            </button>
          ) : (
            <button className="btn" onClick={onAddToQueue}>
              <IconQueue />
              {t('watch.addToQueue')}
            </button>
          )}

          <button className="btn" onClick={onOpenSave}>
            <IconPlaylistAdd />
            Save
          </button>

          <button className={saved ? 'btn btn-on' : 'btn'} onClick={onOpenDownload} title={saved ? t('watch.savedToCache') : t('watch.download')}>
            {saved ? <IconCheck /> : <IconDownload />}
            {downloadTask && downloadTask.phase !== 'failed'
              ? downloadTask.phase === 'saving'
                ? t('watch.saving')
                : downloadTask.phase === 'waiting'
                  ? t('watch.waiting')
                  : downloadTask.phase === 'preparing' ? t('watch.preparing') : t('watch.downloading', { progress: Math.round(downloadTask.progress * 100) })
              : saved
                ? t('watch.downloaded')
                : t('watch.download')}
          </button>

          {sourceUrl ? (
            <a className="btn" href={sourceUrl} target="_blank" rel="noopener noreferrer" title={t('watch.openSource')}>
              <IconYouTube />
              {t('watch.source')}
            </a>
          ) : null}
          {watched ? (
            <span className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <IconCheck style={{ width: 13, height: 13, fill: 'currentColor' }} />
              {t('watch.watched')}
            </span>
          ) : null}
        </div>
      </div>

      {/* Description box: technical details, file path (admins), description */}
      <div className={expanded ? 'watch-desc' : 'watch-desc collapsed'}>
        <div className="stats">{details}</div>
        {video.path ? <div className="filepath" title={video.path}>{video.path}</div> : null}
        <div className="text">
          {video.plot ? linkify(video.plot, { duration: video.duration, onSeek }) : t('watch.noDescription')}
        </div>
        {(video.plot?.length ?? 0) > 160 ? <button onClick={onExpandedChange}>{expanded ? t('watch.showLess') : t('watch.showMore')}</button> : null}
      </div>

      {visible.producers && producers.length ? (
        <section className="video-producers" aria-label={t('watch.producers')}>
          <h2>{t('watch.producers')}</h2>
          <div className="producer-row">
            {producers.map((producer) => (
              <Link className="producer-chip" key={producer.id} to={`/producer/${producer.id}`}>
                <img src={urls.producerImage(producer.id, producer.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} />
                <span>{producer.name}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {visible.actors && actors.length ? (
        <section className="video-actors" aria-label={t('watch.actors')}>
          <h2>{t('watch.actors')}</h2>
          <div className="actor-row">
            {actors.map((actor) => (
              <Link className="actor-chip" key={actor.id} to={`/actor/${actor.id}`}>
                <img src={urls.actorImage(actor.id, actor.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} />
                <span>{actor.name}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {visible.tags && tags.length ? (
        <section className="video-tags" aria-label={t('watch.tags')}>
          <h2>{t('watch.tags')}</h2>
          <div className="tag-row">{tags.map((tag) => <Link className="tag-chip" key={tag.id} to={`/tag/${tag.id}`}>#{tag.name}</Link>)}</div>
        </section>
      ) : null}
    </>
  );
}

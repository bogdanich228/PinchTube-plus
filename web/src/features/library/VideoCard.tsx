/*
 * VideoCard.tsx — how a single video is shown in lists.
 *
 *   Thumb          the thumbnail with its duration, "Watched" badge and
 *                  progress bar; also used by the queue and playlist lists
 *   VideoCard      a thumbnail, title, channel and date, as on the home page
 *                  rows (VideoRail.tsx) and grids (VideoBrowser.tsx)
 *   VideoListItem  a smaller side-by-side version for the watch page's "Up next"
 * In "queue mode" (features/queue/queue-context.tsx) tapping a card adds the video to
 * the queue instead of opening it.
 */

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { VideoDto } from '../../shared/api/types';
import { urls } from '../../shared/api/types';
import { formatDuration, formatRelative } from '../../shared/utils/format';
import { useI18n } from '../../shared/i18n';
import { useVisibleSections } from '../auth/useVisibleSections';
import { IconCheck, IconDownload, IconFilm, IconMore } from '../../shared/ui/Icons';
import { useQueue } from '../queue/queue-context';
import { useApp } from '../auth/app-context';
import { useIsSaved } from '../downloads/offline';

interface Props {
  video: VideoDto;
  showChannel?: boolean;
  showAvatar?: boolean;
  compact?: boolean;
  thumbWidth?: number;
}

/** A video's thumbnail, faded if watched (when that setting is on), with its badges. */
export function Thumb({ video, width = 480 }: { video: VideoDto; width?: number }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const previewRef = useRef<HTMLVideoElement>(null);
  const previewStart = useRef(0);
  const { settings, user } = useApp();
  const saved = useIsSaved(user?.id ?? null, video.id);
  const dimmed = video.progress.watched && settings?.appearance.dimWatched !== false;
  const percent =
    video.duration && video.progress.position > 0
      ? Math.min(100, (video.progress.position / video.duration) * 100)
      : 0;

  // A short loop feels like YouTube's hover previews without asking the
  // browser to download any video until the pointer is actually over a card.
  const startPreview = () => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    setPreviewReady(false);
    setPreviewing(true);
  };

  const stopPreview = () => {
    previewRef.current?.pause();
    setPreviewing(false);
    setPreviewReady(false);
  };

  const playPreview = () => {
    const player = previewRef.current;
    if (!player) return;

    // Avoid spoilers from the very first frame while leaving enough room for
    // a six-second loop, including on short clips.
    const duration = Number.isFinite(player.duration) ? player.duration : video.duration ?? 0;
    previewStart.current = duration > 12 ? Math.min(duration * 0.1, duration - 6) : 0;
    player.currentTime = previewStart.current;
    void player.play().then(() => setPreviewReady(true)).catch(() => setPreviewing(false));
  };

  return (
    <div
      className={`${dimmed ? 'thumb watched-dim' : 'thumb'}${previewing ? ' previewing' : ''}${previewReady ? ' preview-ready' : ''}`}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') startPreview();
      }}
      onPointerLeave={stopPreview}
    >
      {video.hasThumb && !failed ? (
        <img
          src={urls.videoThumb(video.id, width)}
          alt=""
          loading="lazy"
          decoding="async"
          width={width}
          height={Math.round((width * 9) / 16)}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="thumb-fallback">
          <IconFilm />
        </div>
      )}

      {previewing ? (
        <video
          ref={previewRef}
          className="thumb-preview"
          src={urls.original(video.id)}
          muted
          playsInline
          preload="metadata"
          aria-hidden="true"
          onLoadedMetadata={playPreview}
          onTimeUpdate={(event) => {
            if (event.currentTarget.currentTime >= previewStart.current + 6) {
              event.currentTarget.currentTime = previewStart.current;
            }
          }}
          onError={stopPreview}
        />
      ) : null}

      {video.duration ? <span className="badge-duration">{formatDuration(video.duration)}</span> : null}

      {video.progress.watched ? (
        <span className="badge-watched">
          <IconCheck />
          {t('catalog.card.watched')}
        </span>
      ) : null}

      {saved ? <DownloadedBadge /> : null}

      {percent > 0 && !video.progress.watched ? (
        <div className="progress-bar">
          <span style={{ width: `${percent}%` }} />
        </div>
      ) : null}
    </div>
  );
}

/** The mark in the corner of a thumbnail showing a video is in the browser cache. */
export function DownloadedBadge() {
  const { t } = useI18n();
  return (
    <span className="badge-downloaded" title={t('catalog.card.savedToCache')} aria-label={t('catalog.card.downloaded')} role="img">
      <IconDownload />
    </span>
  );
}

/** A video tile linking to its watch page. */
export function VideoCard({ video, showChannel = true, showAvatar = true, thumbWidth = 480 }: Props) {
  const { locale, t } = useI18n();
  const { queueMode, add, contains } = useQueue();
  const queued = contains(video.id);
  const { channels, shorts } = useVisibleSections();
  const displayChannel = showChannel && channels;

  return (
    <Link
      className={queueMode ? 'card queueing' : 'card'}
      to={video.isShort && shorts ? `/shorts?video=${encodeURIComponent(video.id)}` : `/watch/${video.id}`}
      title={video.title}
      onClick={(event) => {
        // While adding to the queue, a tap collects the video rather than
        // opening it.
        if (!queueMode) return;
        event.preventDefault();
        if (!queued) void add(video.id);
      }}
    >
      {queueMode ? (
        <span className={queued ? 'queue-flag added' : 'queue-flag'}>
          {queued ? t('catalog.card.inQueue') : t('catalog.card.addToQueue')}
        </span>
      ) : null}
      <Thumb video={video} width={thumbWidth} />
      <div className="card-body">
        {showAvatar && displayChannel ? (
          <img
            className="card-avatar"
            src={urls.channelArt(video.channelId, 'poster', 160)}
            alt=""
            loading="lazy"
            onError={(event) => {
              (event.currentTarget as HTMLImageElement).style.visibility = 'hidden';
            }}
          />
        ) : null}
        <div className="card-text">
          <h3 className="card-title">{video.title}</h3>
          <div className="card-meta">
            {displayChannel ? <div>{video.channelTitle}</div> : null}
            <div>{formatRelative(video.aired, locale)}</div>
          </div>
        </div>
      </div>
    </Link>
  );
}

/** A compact portrait card for classified Shorts, reusing thumbnail badges and routing. */
export function ShortsCard({ video }: Pick<Props, 'video'>) {
  const { shorts } = useVisibleSections();
  const { t } = useI18n();
  const target = shorts ? `/shorts?video=${encodeURIComponent(video.id)}` : `/watch/${video.id}`;
  return <article className="shorts-card" title={video.title}>
    <Link to={target} className="shorts-card-link"><div className="shorts-thumb"><Thumb video={video} width={320} /></div><h3>{video.title}</h3></Link>
    <details className="shorts-card-menu"><summary aria-label={t('common.more')} title={t('common.more')}><IconMore /></summary><Link to={`/watch/${video.id}?regular=1`}>{t('shorts.openRegular')}</Link></details>
  </article>;
}

/** A compact row version of the card, for "Up next". */
export function VideoListItem({ video, showChannel = true }: Props) {
  const { locale } = useI18n();
  const { queueMode, add, contains } = useQueue();
  const queued = contains(video.id);
  const { channels, shorts } = useVisibleSections();

  return (
    <Link
      className={queueMode ? 'upnext-item queueing' : 'upnext-item'}
      to={video.isShort && shorts ? `/shorts?video=${encodeURIComponent(video.id)}` : `/watch/${video.id}`}
      title={video.title}
      onClick={(event) => {
        if (!queueMode) return;
        event.preventDefault();
        if (!queued) void add(video.id);
      }}
    >
      <Thumb video={video} width={320} />
      <div className="card-text">
        <h3 className="card-title">{video.title}</h3>
        <div className="card-meta">
          {showChannel && channels ? <div>{video.channelTitle}</div> : null}
          <div>{formatRelative(video.aired, locale)}</div>
        </div>
      </div>
    </Link>
  );
}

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

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const [visible, setVisible] = useState(false);
  const [generatedThumb, setGeneratedThumb] = useState<string | null>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const previewRef = useRef<HTMLVideoElement>(null);
  const previewTimer = useRef<number | null>(null);
  const previewGeneration = useRef(0);
  const previewOperation = useRef<number | null>(null);
  const previewStart = useRef(0);
  const { settings, user } = useApp();
  const saved = useIsSaved(user?.id ?? null, video.id);
  const dimmed = video.progress.watched && settings?.appearance.dimWatched !== false;
  const percent =
    video.duration && video.progress.position > 0
      ? Math.min(100, (video.progress.position / video.duration) * 100)
      : 0;

  // Missing posters are generated only for cards near the viewport. This keeps
  // browsing a large library from enqueuing its entire backlog at once.
  useEffect(() => {
    const element = thumbRef.current;
    if (!element || video.hasThumb) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '200px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [video.hasThumb, video.id]);

  useEffect(() => {
    setFailed(false);
    setGeneratedThumb(null);
  }, [video.id]);

  useEffect(() => {
    if (video.hasThumb || !visible) return;
    let cancelled = false;
    let timer: number | null = null;
    const poll = async () => {
      try {
        const response = await fetch(urls.videoThumb(video.id, width), { cache: 'no-store' });
        if (cancelled) return;
        if (response.status === 200) {
          setGeneratedThumb(`${urls.videoThumb(video.id, width)}&generated=${Date.now()}`);
          return;
        }
        // 424 marks a generation failure for this file version; do not retry forever.
        if (response.status !== 424) timer = window.setTimeout(() => void poll(), 4_000);
      } catch {
        if (!cancelled) timer = window.setTimeout(() => void poll(), 8_000);
      }
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [video.hasThumb, video.id, visible, width]);

  const clearPreviewTimer = useCallback(() => {
    if (previewTimer.current !== null) {
      window.clearTimeout(previewTimer.current);
      previewTimer.current = null;
    }
  }, []);

  // Matches the player teardown sequence so that the browser releases the
  // request and decoder before React removes the preview element.
  const releasePreview = useCallback((updateState = true) => {
    previewGeneration.current += 1;
    previewOperation.current = null;
    clearPreviewTimer();

    const player = previewRef.current;
    if (player) {
      player.pause();
      player.removeAttribute('src');
      try {
        player.load();
      } catch {
        // The element can already be detaching during React cleanup.
      }
    }

    if (updateState) {
      setPreviewing(false);
      setPreviewReady(false);
    }
  }, [clearPreviewTimer]);

  // A short loop feels like YouTube's hover previews without asking the
  // browser to download any video until the pointer is actually over a card.
  const startPreview = useCallback(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    releasePreview(false);
    const generation = previewGeneration.current;
    setPreviewReady(false);
    // Defer mounting by one task so a rapid pointer move can cancel it before
    // the browser starts a request.
    previewTimer.current = window.setTimeout(() => {
      previewTimer.current = null;
      if (previewGeneration.current === generation) {
        previewOperation.current = generation;
        setPreviewing(true);
      }
    }, 0);
  }, [releasePreview]);

  const stopPreview = useCallback(() => releasePreview(), [releasePreview]);

  const playPreview = useCallback(() => {
    const player = previewRef.current;
    if (!player) return;
    const generation = previewOperation.current;
    if (generation === null || generation !== previewGeneration.current) return;

    // Avoid spoilers from the very first frame while leaving enough room for
    // a six-second loop, including on short clips.
    const duration = Number.isFinite(player.duration) ? player.duration : video.duration ?? 0;
    previewStart.current = duration > 12 ? Math.min(duration * 0.1, duration - 6) : 0;
    player.currentTime = previewStart.current;
    void player.play()
      .then(() => {
        if (previewOperation.current === generation && previewGeneration.current === generation && previewRef.current === player) {
          setPreviewReady(true);
        }
      })
      .catch(() => {
        if (previewOperation.current === generation && previewGeneration.current === generation && previewRef.current === player) {
          releasePreview();
        }
      });
  }, [releasePreview, video.duration]);

  const setPreviewRef = useCallback((player: HTMLVideoElement | null) => {
    if (!player && previewRef.current) {
      const previous = previewRef.current;
      previous.pause();
      previous.removeAttribute('src');
      try {
        previous.load();
      } catch {
        // The browser may have already started removing the element.
      }
    }
    previewRef.current = player;
  }, []);

  useLayoutEffect(() => () => releasePreview(), [releasePreview, video.id]);

  return (
    <div
      ref={thumbRef}
      className={`${dimmed ? 'thumb watched-dim' : 'thumb'}${previewing ? ' previewing' : ''}${previewReady ? ' preview-ready' : ''}`}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') startPreview();
      }}
      onPointerLeave={stopPreview}
    >
      {(video.hasThumb || generatedThumb) && !failed ? (
        <img
          src={generatedThumb ?? urls.videoThumb(video.id, width)}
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
          key={video.id}
          ref={setPreviewRef}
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

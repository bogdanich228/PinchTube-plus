/*
 * StatsPanel.tsx — the player's "Stats for nerds" panel.
 *
 * What the player and the server are doing right now, for working out why a
 * video pauses to buffer. The numbers answer three questions: is enough
 * saved up ahead (buffer), is data arriving faster than it plays (loading),
 * and for converted qualities, is the time going on the server encoding a
 * segment or on the network carrying it.
 *
 * Opened from the player's settings menu (Player.tsx). It reads the <video>
 * element and hls.js directly, and asks the server for the encoder's status
 * (GET /api/stream/:id/:quality/status, server/src/modules/transcode).
 */

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import Hls from 'hls.js';
import { api } from '../../shared/api/client';
import { formatBytes } from '../../shared/utils/format';
import { useI18n } from '../../shared/i18n';

/** What the player passes in. */
interface Props {
  videoRef: RefObject<HTMLVideoElement>;
  hlsRef: MutableRefObject<Hls | null>;
  videoId: string;
  /** What is playing, as the quality button shows it. */
  label: string;
  /** True when the file itself is playing rather than a converted copy. */
  direct: boolean;
  /** The converted quality being played, as the server names it, or null. */
  rendition: () => string | null;
  /** The file's average bitrate in bits per second, when known. */
  fileBitrate: number | null;
  codec: string | null;
  onClose: () => void;
}

/** Timings of one downloaded segment. */
interface Segment {
  bytes: number;
  /** From asking to the first byte: the server finding or encoding it. */
  waitMs: number;
  /** From the first byte to the last: the network. */
  transferMs: number;
}

/** The server's encoder status. */
interface EncodeStatus {
  running: boolean;
  encoder: string | null;
  speed: number | null;
}

/** How far back the loading rate is averaged over. */
const RATE_WINDOW_MS = 6000;
const SEGMENTS_KEPT = 6;
const STATUS_POLL_MS = 2000;

function objectValue(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function StatsPanel({ videoRef, hlsRef, videoId, label, direct, rendition, fileBitrate, codec, onClose }: Props) {
  const { t, formatNumber } = useI18n();
  const [, setTick] = useState(0);
  const samples = useRef<{ at: number; end: number }[]>([]);
  const segments = useRef<Segment[]>([]);
  const stalls = useRef({ count: 0, totalMs: 0, lastMs: 0, since: 0 });
  const [status, setStatus] = useState<EncodeStatus | null>(null);

  // Redraw once a second, sampling how far ahead the buffer reaches each time.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const element = videoRef.current;
      if (element) {
        const end = bufferedEnd(element);
        const list = samples.current;
        const now = performance.now();
        // A seek starts a new stretch of buffer, so the old samples no longer compare.
        if (list.length && end < list[list.length - 1].end) list.length = 0;
        list.push({ at: now, end });
        while (list.length > 1 && now - list[0].at > RATE_WINDOW_MS) list.shift();
      }
      setTick((n) => n + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [videoRef]);

  // Pauses to buffer, leaving out the ones that follow a seek.
  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    const onWaiting = () => {
      if (!element.seeking && !stalls.current.since) stalls.current.since = performance.now();
    };
    const onPlaying = () => {
      const { since } = stalls.current;
      if (!since) return;
      const ms = performance.now() - since;
      stalls.current = { count: stalls.current.count + 1, totalMs: stalls.current.totalMs + ms, lastMs: ms, since: 0 };
    };
    const onSeeking = () => {
      stalls.current.since = 0;
    };
    element.addEventListener('waiting', onWaiting);
    element.addEventListener('playing', onPlaying);
    element.addEventListener('seeking', onSeeking);
    return () => {
      element.removeEventListener('waiting', onWaiting);
      element.removeEventListener('playing', onPlaying);
      element.removeEventListener('seeking', onSeeking);
    };
  }, [videoRef]);

  // Timings of each converted segment. The player's hls.js instance is
  // replaced when the source changes, so the subscription follows it.
  useEffect(() => {
    let subscribed: Hls | null = null;
    const onLoaded = (_event: string, data: unknown) => {
      const payload = objectValue(data);
      const fragment = objectValue(payload?.frag);
      const stats = objectValue(fragment?.stats) ?? objectValue(payload?.stats);
      const loading = objectValue(stats?.loading);
      const end = numberValue(loading?.end);
      const start = numberValue(loading?.start);
      const firstByte = numberValue(loading?.first);
      if (end === null || start === null || end <= 0) return;
      const first = firstByte !== null && firstByte > 0 ? firstByte : end;
      segments.current.push({
        bytes: numberValue(stats?.loaded) ?? numberValue(stats?.total) ?? 0,
        waitMs: Math.max(0, first - start),
        transferMs: Math.max(0, end - first),
      });
      if (segments.current.length > SEGMENTS_KEPT) segments.current.shift();
    };
    const follow = () => {
      const hls = hlsRef.current;
      if (hls === subscribed) return;
      subscribed?.off(Hls.Events.FRAG_LOADED, onLoaded);
      segments.current = [];
      subscribed = hls;
      subscribed?.on(Hls.Events.FRAG_LOADED, onLoaded);
    };
    follow();
    const timer = window.setInterval(follow, 1000);
    return () => {
      window.clearInterval(timer);
      subscribed?.off(Hls.Events.FRAG_LOADED, onLoaded);
    };
  }, [hlsRef]);

  // What the server's encoder is up to, for converted qualities.
  const renditionRef = useRef(rendition);
  renditionRef.current = rendition;
  useEffect(() => {
    if (direct) {
      setStatus(null);
      return;
    }
    let busy = false;
    let cancelled = false;
    const poll = () => {
      const id = renditionRef.current();
      if (busy || !id) return;
      busy = true;
      api
        .get<EncodeStatus>(`/api/stream/${videoId}/${id}/status`)
        .then((next) => !cancelled && setStatus(next))
        .catch(() => !cancelled && setStatus(null))
        .finally(() => {
          busy = false;
        });
    };
    poll();
    const timer = window.setInterval(poll, STATUS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [direct, videoId]);

  // ---- the numbers shown, worked out on each redraw ----
  const element = videoRef.current;
  const ahead = element ? Math.max(0, bufferedEnd(element) - element.currentTime) : 0;

  const list = samples.current;
  const span = list.length > 1 ? (list[list.length - 1].at - list[0].at) / 1000 : 0;
  const rate = span >= 2 ? (list[list.length - 1].end - list[0].end) / span : null;
  const rateBits = rate !== null && direct && fileBitrate ? rate * fileBitrate : null;

  const quality = element?.getVideoPlaybackQuality?.();
  const picture = element?.videoWidth ? `${element.videoWidth}×${element.videoHeight}` : '–';

  const segs = segments.current;
  const average = (pick: (s: Segment) => number) => segs.reduce((sum, s) => sum + pick(s), 0) / segs.length;
  const waitMs = segs.length ? average((s) => s.waitMs) : 0;
  const transferMs = segs.length ? average((s) => s.transferMs) : 0;
  const segBytes = segs.length ? average((s) => s.bytes) : 0;
  // Very short transfers are too quick to time; the speed is just "plenty".
  const networkBits = segs.length && transferMs >= 20 ? (segBytes * 8) / (transferMs / 1000) : null;

  const stall = stalls.current;

  return (
    <div
      className="player-stats"
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <button className="player-stats-close" type="button" onClick={onClose} aria-label={t('player.closeStats')}>
        ×
      </button>
      <dl>
        <dt>{t('player.stats.playing')}</dt>
        <dd>
          {label} · {direct ? t('player.stats.fileItself') : t('player.stats.converted')}
        </dd>

        <dt>{t('player.stats.picture')}</dt>
        <dd>
          {picture}
          {codec ? ` · ${codec.toUpperCase()}` : ''}
          {direct && fileBitrate ? ` · ${formatBits(fileBitrate)} ${t('player.stats.average')}` : ''}
        </dd>

        <dt>{t('player.stats.savedAhead')}</dt>
        <dd>{ahead.toFixed(1)} s</dd>

        <dt>{t('player.stats.loading')}</dt>
        <dd>
          {rate === null ? t('player.stats.measuring') : t('player.stats.playbackSpeed', { speed: rate.toFixed(1) })}
          {rateBits !== null && rate! > 0.05 ? ` (≈ ${formatBits(rateBits)})` : ''}
        </dd>

        <dt>{t('player.stats.bufferingStops')}</dt>
        <dd>
          {stall.count === 0
            ? stall.since
              ? t('player.stats.waitingNow')
              : t('player.stats.noneSinceOpened')
            : t('player.stats.stallSummary', { count: formatNumber(stall.count), last: (stall.lastMs / 1000).toFixed(1), total: (stall.totalMs / 1000).toFixed(1) })}
        </dd>

        <dt>{t('player.stats.droppedFrames')}</dt>
        <dd>
          {quality ? t('player.stats.frames', { dropped: formatNumber(quality.droppedVideoFrames), total: formatNumber(quality.totalVideoFrames) }) : '–'}
        </dd>

        {!direct ? (
          <>
            <dt>{t('player.stats.segments')}</dt>
            <dd>
              {segs.length
                ? t('player.stats.segmentSummary', { size: formatBytes(segBytes), server: (waitMs / 1000).toFixed(2), network: (transferMs / 1000).toFixed(2) })
                : t('player.stats.noneLoaded')}
            </dd>

            <dt>{t('player.stats.network')}</dt>
            <dd>{networkBits !== null ? formatBits(networkBits) : segs.length ? t('player.stats.tooQuick') : '–'}</dd>

            <dt>{t('player.stats.serverEncoder')}</dt>
            <dd>
              {status === null
                ? '–'
                : status.running
                  ? `${status.encoder === 'vaapi' ? t('player.stats.encoder.vaapi') : status.encoder === 'qsv' ? t('player.stats.encoder.qsv') : status.encoder === 'nvenc' ? t('player.stats.encoder.nvenc') : status.encoder === 'software' ? t('player.stats.encoder.software') : status.encoder ?? '–'}${
                      status.speed !== null ? ` · ${t('player.stats.playbackSpeed', { speed: status.speed.toFixed(1) })}` : ''
                    }`
                  : t('player.stats.idle')}
            </dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}

/** The end of the buffered stretch the playhead is in, or the playhead itself. */
function bufferedEnd(element: HTMLVideoElement): number {
  const ranges = element.buffered;
  const time = element.currentTime;
  for (let i = 0; i < ranges.length; i++) {
    if (time >= ranges.start(i) - 0.25 && time <= ranges.end(i)) return ranges.end(i);
  }
  return time;
}

/** A speed in Mbit/s. */
function formatBits(bitsPerSecond: number): string {
  const mbit = bitsPerSecond / 1_000_000;
  return mbit >= 10 ? `${Math.round(mbit)} Mbit/s` : `${mbit.toFixed(1)} Mbit/s`;
}

import { useState, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import Hls from 'hls.js';
import type { VideoDto, WatchPayload } from '../../../shared/api/types';
import { urls } from '../../../shared/api/types';
import { shortSide } from '../../../shared/utils/format';
import { useI18n } from '../../../shared/i18n';
import { addPlayerDiagnostic, addNetworkDiagnostic } from '../../../shared/diagnostics/playback';

// The server waits up to 90 seconds for ffmpeg to produce an on-demand
// segment. Keep the client request alive a little longer, so a slow software
// transcode is not mistaken for a broken connection at the same instant.
const SEGMENT_LOADING_TIMEOUT_MS = 100_000;
const MAX_NETWORK_RECOVERY_ATTEMPTS = 3;
const NETWORK_RECOVERY_DELAYS_MS = [1_000, 2_000, 4_000] as const;

interface UseHlsPlaybackOptions {
  video: VideoDto;
  playback: WatchPayload['playback'];
  quality: string;
  isDevice: boolean;
  offline: { url: string } | null;
  isOriginal: boolean;
  transport: boolean;
  isAudio: boolean;
  videoRef: { current: HTMLVideoElement | null };
  resumeRef: { current: number };
  autoplayedRef: { current: boolean };
  setError: Dispatch<SetStateAction<string | null>>;
  setWaiting: Dispatch<SetStateAction<boolean>>;
  setAutoLevelLabel: Dispatch<SetStateAction<string>>;
}

/** An hls.js level's quality number, named by its shorter side like the server's renditions. */
export function levelSize(level: { width: number; height: number }): number {
  return shortSide(level.width, level.height) ?? 0;
}

/** Manages video source selection and the hls.js instance lifecycle. */
export function useHlsPlayback({
  video,
  playback,
  quality,
  isDevice,
  offline,
  isOriginal,
  transport,
  isAudio,
  videoRef,
  resumeRef,
  autoplayedRef,
  setError,
  setWaiting,
  setAutoLevelLabel,
}: UseHlsPlaybackOptions) {
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const hlsRef = useRef<Hls | null>(null);
  const useHlsJs = useMemo(() => Hls.isSupported() &&
    !(transport && document.createElement('video').canPlayType('application/vnd.apple.mpegurl')), [transport]);
  const tsOriginal = transport && isOriginal;
  const [safeVideo, setSafeVideo] = useState<string | null>(null);
  const safe = safeVideo === video.id;
  const originalVariant = safe ? 'original-safe' : 'original';
  const resumePlaying = useRef(false);
  const standalone = transport && !isDevice && quality !== 'auto';

  // Reloading the media element is only needed when the *kind* of source changes.
  const sourceKey = isDevice
    ? 'device'
    : isOriginal
      ? tsOriginal ? `ts:${originalVariant}` : 'original'
      : isAudio
        ? 'audio'
        : useHlsJs && !standalone
          ? 'hls'
          : `native:${quality}`;

  function applyLevel(hls: Hls, wanted: string) {
    if (standalone) return;
    if (wanted === 'auto' || wanted === 'original' || wanted === 'audio') {
      hls.currentLevel = -1;
      return;
    }
    const target = playback.renditions.find((rendition) => rendition.id === wanted);
    if (!target) {
      hls.currentLevel = -1;
      return;
    }
    const index = hls.levels.findIndex((level) => levelSize(level) === target.size);
    hls.currentLevel = index >= 0 ? index : -1;
  }

  // Sets up the <video> element's source for the current kind of playback
  // (file, hls.js, native HLS or audio), resuming at the right position.
  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;

    setError(null);
    setWaiting(true);

    const seekTo = resumeRef.current;
    const controller = new AbortController();
    const retryOriginal = () => {
      if (controller.signal.aborted) return;
      if (safe) {
        setWaiting(false);
        setError(tRef.current('player.hlsPlaybackFailed'));
        return;
      }
      resumeRef.current = element.currentTime || resumeRef.current;
      resumePlaying.current = !element.paused || resumePlaying.current;
      setSafeVideo(video.id);
    };
    const rememberPlay = () => { resumePlaying.current = true; };
    const rememberPause = () => { if (!element.error) resumePlaying.current = false; };
    if (tsOriginal) {
      element.addEventListener('error', retryOriginal);
      element.addEventListener('play', rememberPlay);
      element.addEventListener('pause', rememberPause);
    } else {
      resumePlaying.current = false;
    }
    const cleanupTransport = () => {
      controller.abort();
      element.removeEventListener('error', retryOriginal);
      element.removeEventListener('play', rememberPlay);
      element.removeEventListener('pause', rememberPause);
    };

    // A cold remux may outlast the browser's manifest timeout. Wait for the
    // cached VOD before giving its URL to either native HLS or hls.js.
    const loadVariant = (load: (url: string) => void) => {
      const url = urls.hlsVariant(video.id, tsOriginal ? originalVariant : quality);
      if (!transport || (!tsOriginal && video.duration)) {
        load(url);
        return;
      }
      void fetch(url, { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error(String(response.status));
        await response.text();
        if (!controller.signal.aborted) load(url);
      }).catch(() => {
        if (controller.signal.aborted) return;
        if (tsOriginal) retryOriginal();
        else {
          setWaiting(false);
          setError(tRef.current('player.hlsPlaybackFailed'));
        }
      });
    };

    const applyResume = () => {
      if (Number.isFinite(element.duration) && (transport
        ? seekTo > 0 && seekTo < element.duration
        : seekTo > 1 && seekTo < element.duration - 2)) {
        try {
          element.currentTime = seekTo;
        } catch {
          /* some browsers refuse until they have data */
        }
      }
      setWaiting(false);

      // Only on the first load of this video — switching quality must not
      // restart a video the viewer had deliberately paused.
      if ((tsOriginal && resumePlaying.current) || (playback.autoplayOnOpen && !autoplayedRef.current)) {
        resumePlaying.current = false;
        autoplayedRef.current = true;
        void element.play().catch(() => {
          /* blocked until the viewer interacts; the play button is right there */
        });
      }
    };

    element.addEventListener('loadedmetadata', applyResume, { once: true });

    if (isDevice && offline) {
      element.src = offline.url;
      element.load();
    } else if (isOriginal && !transport) {
      element.src = urls.original(video.id);
      element.load();
    } else if (isAudio && !useHlsJs) {
      loadVariant(url => { element.src = url; element.load(); });
    } else if (useHlsJs) {
      let disposed = false;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      let networkRecoveryAttempts = 0;
      let waitingForUserRetry = false;

      const cancelScheduledRetry = () => {
        if (retryTimer !== null) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
      };

      const failPlayback = () => {
        cancelScheduledRetry();
        waitingForUserRetry = true;
        setWaiting(false);
        setError(tRef.current('player.hlsPlaybackFailed'));
        // Leave the normal play control in its retry state instead of keeping
        // the UI in a stalled "playing" state after recovery is exhausted.
        element.pause();
      };

      const hls = new Hls({
        enableWorker: true,
        ...(transport && !video.duration ? {
          playlistLoadPolicy: {
            default: { maxTimeToFirstByteMs: 3_600_000, maxLoadTimeMs: 3_600_000, timeoutRetry: null, errorRetry: null },
          },
        } : {}),
        lowLatencyMode: false,
        backBufferLength: 60,
        maxBufferLength: 30,
        maxMaxBufferLength: 180,
        // hls.js 1.7 uses load policies. Retries are handled below so each
        // server-side segment wait consumes one bounded recovery attempt.
        fragLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: SEGMENT_LOADING_TIMEOUT_MS,
            maxLoadTimeMs: SEGMENT_LOADING_TIMEOUT_MS,
            timeoutRetry: null,
            errorRetry: null,
          },
        },
      });
      hlsRef.current = hls;
      hls.attachMedia(element);
      // Audio-only is a standalone variant rather than a rung of the ladder, so
      // that adaptive switching can never drop the picture on its own.
      if (standalone) loadVariant(url => hls.loadSource(url));
      else hls.loadSource(isAudio ? urls.hlsAudio(video.id) : urls.hlsMaster(video.id));

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyLevel(hls, quality);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const level = hls.levels[data.level];
        setAutoLevelLabel(level && levelSize(level) ? `${levelSize(level)}p` : '');
      });
      hls.on(Hls.Events.FRAG_LOADED, (_event, data) => {
        const stats = data.stats;
        if (stats && Number.isFinite(stats.trequest) && Number.isFinite(stats.tload)) addNetworkDiagnostic(video.id, undefined, stats.tload - stats.trequest);
      });

      const onPlaying = () => {
        // A successful resume is the boundary for a new sequence of failures.
        networkRecoveryAttempts = 0;
        waitingForUserRetry = false;
        cancelScheduledRetry();
      };
      element.addEventListener('playing', onPlaying);

      const onPlay = () => {
        if (!waitingForUserRetry || disposed) return;
        waitingForUserRetry = false;
        networkRecoveryAttempts = 0;
        setError(null);
        setWaiting(true);
        hls.startLoad();
      };
      element.addEventListener('play', onPlay);

      hls.on(Hls.Events.ERROR, (_event, data) => {
        addPlayerDiagnostic(video.id, 'hlsErrors', data.type);
        const status = (data.response as { code?: unknown } | undefined)?.code;
        if (typeof status === 'number') addNetworkDiagnostic(video.id, status);
        if (!data.fatal) return;
        if (status === 415 || status === 404) {
          failPlayback();
          return;
        }
        if (tsOriginal && !safe) {
          retryOriginal();
          return;
        }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (networkRecoveryAttempts >= MAX_NETWORK_RECOVERY_ATTEMPTS) {
            failPlayback();
            return;
          }
          const delay = NETWORK_RECOVERY_DELAYS_MS[networkRecoveryAttempts];
          networkRecoveryAttempts += 1;
          cancelScheduledRetry();
          setWaiting(true);
          retryTimer = setTimeout(() => {
            retryTimer = null;
            if (!disposed && hlsRef.current === hls) hls.startLoad();
          }, delay);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          failPlayback();
        }
      });

      // These are deliberately local to the HLS branch so native and Direct
      // Play paths keep their existing browser-managed recovery behaviour.
      return () => {
        disposed = true;
        cleanupTransport();
        cancelScheduledRetry();
        element.removeEventListener('loadedmetadata', applyResume);
        element.removeEventListener('playing', onPlaying);
        element.removeEventListener('play', onPlay);
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
        element.removeAttribute('src');
        try {
          element.load();
        } catch {
          /* teardown race */
        }
      };
    } else if (standalone) {
      loadVariant(url => { element.src = url; element.load(); });
    } else {
      element.src = quality === 'auto' ? urls.hlsMaster(video.id) : urls.hlsVariant(video.id, quality);
      element.load();
    }

    return () => {
      cleanupTransport();
      element.removeEventListener('loadedmetadata', applyResume);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      element.removeAttribute('src');
      try {
        element.load();
      } catch {
        /* teardown race */
      }
    };
    // `quality` intentionally excluded: pinning a level does not reload the source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id, sourceKey]);

  return { hlsRef, sourceKey, applyLevel };
}

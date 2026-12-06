import { useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import Hls from 'hls.js';
import type { VideoDto, WatchPayload } from '../../../shared/api/types';
import { urls } from '../../../shared/api/types';
import { shortSide } from '../../../shared/utils/format';
import { useI18n } from '../../../shared/i18n';

interface UseHlsPlaybackOptions {
  video: VideoDto;
  playback: WatchPayload['playback'];
  quality: string;
  isDevice: boolean;
  offline: { url: string } | null;
  isOriginal: boolean;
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
  const useHlsJs = useMemo(() => Hls.isSupported(), []);

  // Reloading the media element is only needed when the *kind* of source changes.
  const sourceKey = isDevice
    ? 'device'
    : isOriginal
      ? 'original'
      : isAudio
        ? 'audio'
        : useHlsJs
          ? 'hls'
          : `native:${quality}`;

  function applyLevel(hls: Hls, wanted: string) {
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

    const applyResume = () => {
      if (seekTo > 1 && Number.isFinite(element.duration) && seekTo < element.duration - 2) {
        try {
          element.currentTime = seekTo;
        } catch {
          /* some browsers refuse until they have data */
        }
      }
      setWaiting(false);

      // Only on the first load of this video — switching quality must not
      // restart a video the viewer had deliberately paused.
      if (playback.autoplayOnOpen && !autoplayedRef.current) {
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
    } else if (isOriginal) {
      element.src = urls.original(video.id);
      element.load();
    } else if (isAudio && !useHlsJs) {
      element.src = urls.hlsAudio(video.id);
      element.load();
    } else if (useHlsJs) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60,
        maxBufferLength: 30,
        maxMaxBufferLength: 180,
        // Segments are produced on demand, so the first one can take a moment.
        fragLoadingTimeOut: 60_000,
        fragLoadingMaxRetry: 6,
        fragLoadingRetryDelay: 1000,
        manifestLoadingTimeOut: 20_000,
      });
      hlsRef.current = hls;
      hls.attachMedia(element);
      // Audio-only is a standalone variant rather than a rung of the ladder, so
      // that adaptive switching can never drop the picture on its own.
      hls.loadSource(isAudio ? urls.hlsAudio(video.id) : urls.hlsMaster(video.id));

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyLevel(hls, quality);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const level = hls.levels[data.level];
        setAutoLevelLabel(level && levelSize(level) ? `${levelSize(level)}p` : '');
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          setError(tRef.current('player.hlsPlaybackFailed'));
        }
      });
    } else {
      element.src = quality === 'auto' ? urls.hlsMaster(video.id) : urls.hlsVariant(video.id, quality);
      element.load();
    }

    return () => {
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

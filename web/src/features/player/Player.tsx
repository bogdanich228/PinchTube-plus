/*
 * Player.tsx — the video player.
 *
 * A YouTube-style player built around the browser's own <video> element. It
 * plays one of three ways:
 *   - Original: the file itself (GET /api/stream/:id/original)
 *   - converted qualities over HLS, using the hls.js library (or the
 *     browser's own HLS support on Safari), with the server making segments
 *     on demand (server/src/routes/stream.ts and modules/transcode)
 *   - audio only
 *   - "Browser cache": a copy saved in the browser (features/downloads/offline.ts), which
 *     always comes first when there is one, since it uses no data
 * Which one is chosen depends on the quality menu, the default quality
 * settings, data saver, and a queue's or playlist's own quality.
 *
 * Around that it provides:
 *   - controls: play/pause, previous/next, volume, time and chapter, quality,
 *     speed, subtitles, picture-in-picture, theater mode, fullscreen. On a
 *     phone the quality button moves into the gear menu, which then lists
 *     quality, speed, subtitles and stats, so the bar fits.
 *   - a progress bar split into chapters, with SponsorBlock segments tinted,
 *     plus a skip button or automatic skipping (with Undo)
 *   - asking the server to prepare the video after a sponsor segment before
 *     it is skipped
 *   - keyboard shortcuts, double-tap to seek, swipe gestures for volume and
 *     brightness in fullscreen, and lock-screen / notification controls
 *   - on touch screens, hidden controls cannot receive a tap: the first tap
 *     returns the controls and the next one can use them
 *   - an optional fade-out on pause, resuming where you left off, and
 *     saving progress every few seconds through the onProgress callback
 *   - the "Stats for nerds" panel (StatsPanel.tsx)
 * The watch page (features/watch/Watch.tsx) creates it; it can tell the page what
 * time it is at and when the video ends, and the page can make it seek.
 */

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Chapter } from '../../shared/api/types';
import { api } from '../../shared/api/client';
import { urls } from '../../shared/api/types';
import { formatDuration, shortSide } from '../../shared/utils/format';
import { flattenChapters } from '../../shared/utils/chapters';
import { useI18n } from '../../shared/i18n';
import { PlayerTimeline } from './components/PlayerTimeline';
import { PlayerControls } from './components/PlayerControls';
import { PlayerMenus } from './components/PlayerMenus';
import { PlayerOverlays } from './components/PlayerOverlays';
import { useFullscreen } from './hooks/useFullscreen';
import { useHlsPlayback } from './hooks/useHlsPlayback';
import { levelSize } from './hooks/useHlsPlayback';
import { useMediaSession } from './hooks/useMediaSession';
import { usePlayerKeyboardShortcuts } from './hooks/usePlayerKeyboardShortcuts';
import { MIN_BRIGHTNESS, usePlayerGestures } from './hooks/usePlayerGestures';
import { usePlaybackProgress } from './hooks/usePlaybackProgress';
import type { PlayerHandle, PlayerMenuTab, PlayerProps } from './player.types';
import { chapterAt, clamp01, NARROW_QUERY, preferredQuality } from './player-selectors';
import { addPlayerDiagnostic, setPlaybackDiagnostics } from '../../shared/diagnostics/playback';

// ---- settings and types -----------------------------------------------------

/** How long the controls stay visible after the last touch or mouse move. */
const CONTROL_HIDE_MS = 3000;
/** How far ahead of a sponsor segment to ask the server to prepare where a skip lands. */
const WARM_AHEAD_SECONDS = 30;

/**
 * Cues sit three lines up from the bottom so they clear the control bar, which
 * is where the browser would otherwise park them.
 */
const CUE_LINE = -3;
const CUE_MIN_PX = 16;
const CUE_MAX_PX = 56;
// Shared by player remounts (including consecutive Shorts); browser autoplay
// policy still decides whether a sound-enabled play request may proceed.
let rememberedVolume = 1;
let rememberedMuted = false;

/** Which pop-up menu is open, if any. 'root' is the phone's combined menu. */
type MenuTab = PlayerMenuTab;

/** What the watch page can ask of the player. */
export type { PlayerHandle } from './player.types';

// ---- the player -----------------------------------------------------------------

export const Player = forwardRef<PlayerHandle, PlayerProps>(function Player(
  {
    video,
    playback,
    startAt,
    onProgress,
    onEnded,
    theater = false,
    onToggleTheater,
    forcedQuality,
    dataSaver = false,
    onPrevious,
    onNext,
    trackButtons = false,
    onTime: onTimeProp,
    offline = null,
  },
  ref,
) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef<number | null>(null);
  const resumeRef = useRef<number>(startAt);
  const autoplayedRef = useRef(false);
  /** An in-progress volume fade; the volume it started from is restored afterwards. */
  const fadeRef = useRef<{ interval: number; deadline: number; startVolume: number } | null>(null);
  /** The brief play/pause icon that flashes mid-picture when the big button is hidden. */
  const [flash, setFlash] = useState<{ kind: 'play' | 'pause'; id: number } | null>(null);
  const flashTimer = useRef(0);

  // A copy in the browser cache beats every other choice: it costs no data at all.
  const hasOffline = offline !== null;
  const preferred = useMemo(
    () => (hasOffline ? 'device' : preferredQuality(playback, dataSaver, forcedQuality)),
    [hasOffline, playback, dataSaver, forcedQuality],
  );
  const [quality, setQuality] = useState<string>(preferred);
  const appliedPreferred = useRef(preferred);
  const [autoLevelLabel, setAutoLevelLabel] = useState<string>('');
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(video.duration ?? 0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(rememberedVolume);
  const [muted, setMuted] = useState(rememberedMuted);
  const [speed, setSpeed] = useState(1);
  const [captions, setCaptions] = useState<number>(playback.subtitlesDefault && video.subtitles.length ? 0 : -1);
  const [menu, setMenu] = useState<MenuTab>(null);
  /** Whether the open menu was reached from the combined menu, so it offers "back". */
  const [fromRoot, setFromRoot] = useState(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(NARROW_QUERY).matches ?? false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seekFlash, setSeekFlash] = useState<'left' | 'right' | null>(null);
  const [cueFontPx, setCueFontPx] = useState(22);
  /** What the pointer is over on the scrub bar: a time, and the chapter it falls in. */
  const [scrubHover, setScrubHover] = useState<{ x: number; time: number; title: string } | null>(null);
  const lastReportedRef = useRef(-1);
  /**
   * Last known position and duration. Leaving a video tears the source down
   * (zeroing currentTime) before the final progress save runs, so that save
   * reads from here rather than from the element.
   */
  const lastTimeRef = useRef(startAt);
  const lastDurationRef = useRef(video.duration ?? 0);
  const styleScope = 'cues-' + useId().replace(/[^a-zA-Z0-9]/g, '');

  const isOriginal = quality === 'original' && playback.original.available;
  const isDevice = quality === 'device' && offline !== null;
  /** Playing a whole file (from the server or the browser cache) rather than HLS. */
  const transport = /^(mpegts|mpegtsraw)$/i.test(video.container ?? '');
  const isDirect = (isOriginal && !transport) || isDevice;
  const isAudio = quality === 'audio';

  useEffect(() => {
    setPlaybackDiagnostics(video.id, isDevice ? 'browser-cache' : isOriginal ? 'original' : isAudio ? 'audio-only' : 'HLS', quality);
  }, [video.id, isDevice, isOriginal, isAudio, quality]);

  // Follows the screen width, which a phone turned sideways can cross.
  useEffect(() => {
    const query = window.matchMedia?.(NARROW_QUERY);
    if (!query) return;
    const onChange = () => setNarrow(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // An open menu closes when anything else is pressed (the picture, another
  // control, the page around the player) or Escape is pressed. The buttons
  // that open menus are left to openMenu(), so pressing one still toggles.
  useEffect(() => {
    if (!menu) return;
    const onPress = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.('.player-menu, [data-menu-button]')) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  /** A short message over the picture, e.g. after switching quality automatically. */
  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((value) => (value === message ? null : value)), 2200);
  }, []);

  // Subtitles are sized from the rendered height of the video box, so they stay
  // proportionate in the inline, theater and fullscreen layouts alike.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scale = (playback.subtitleFontScale || 125) / 100;
    const recalculate = () => {
      const height = container.getBoundingClientRect().height || 360;
      const size = Math.round(Math.min(CUE_MAX_PX, Math.max(CUE_MIN_PX, height * 0.038 * scale)));
      setCueFontPx(size);
    };

    recalculate();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(recalculate);
    observer.observe(container);
    return () => observer.disconnect();
  }, [playback.subtitleFontScale]);

  /** Cue positions are per-cue, and cues only exist once the track file loads. */
  const liftCues = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    element.volume = rememberedVolume;
    element.muted = rememberedMuted;
    const tracks = element.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const cues = tracks[i].cues;
      if (!cues) continue;
      for (let j = 0; j < cues.length; j++) {
        const cue = cues[j] as VTTCue;
        if (cue.snapToLines !== false && cue.line !== CUE_LINE) cue.line = CUE_LINE;
      }
    }
  }, []);

  // ---------------------------------------------------------------- source --
  const { hlsRef, sourceKey, applyLevel } = useHlsPlayback({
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
  });

  // Flipping the data saver switch mid-video re-picks the quality there and then.
  useEffect(() => {
    if (preferred === appliedPreferred.current) return;
    appliedPreferred.current = preferred;
    switchQuality(preferred);
    // switchQuality is a hoisted declaration below; it only touches refs and state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferred]);

  // Pin or unpin the hls.js level when the quality menu changes.
  useEffect(() => {
    if (hlsRef.current) applyLevel(hlsRef.current, quality);
  }, [quality]);

  // ------------------------------------------------------------ media events
  // Keeps the player's state (time, buffering, playing, volume...) in step with the <video> element.
  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;

    const onTime = () => {
      if (!dragging) setCurrent(element.currentTime);
      if (element.currentTime > 0) lastTimeRef.current = element.currentTime;
      if (onTimeProp && Math.abs(element.currentTime - lastReportedRef.current) >= 1) {
        lastReportedRef.current = element.currentTime;
        onTimeProp(element.currentTime);
      }
      const ranges = element.buffered;
      if (ranges.length) {
        for (let i = 0; i < ranges.length; i++) {
          if (element.currentTime >= ranges.start(i) && element.currentTime <= ranges.end(i)) {
            setBuffered(ranges.end(i));
            break;
          }
        }
      }
    };
    const onDuration = () => {
      if (Number.isFinite(element.duration) && element.duration > 0) {
        setDuration(element.duration);
        lastDurationRef.current = element.duration;
      }
    };
    const onPlay = () => {
      setPlaying(true);
      setError(null);
    };
    const onPause = () => setPlaying(false);
    const onWaiting = () => setWaiting(true);
    const onPlaying = () => setWaiting(false);
    const onVolume = () => {
      // A fade drives element.volume itself; the slider should stay put.
      if (fadeRef.current) return;
      setVolume(element.volume);
      setMuted(element.muted);
      rememberedVolume = element.volume;
      rememberedMuted = element.muted;
    };
    const onError = () => {
      addPlayerDiagnostic(video.id, 'playerErrors', String(element.error?.code ?? 'media-error'));
      if (transport && isOriginal) return; // The HLS hook retries at source resolution.
      if (transport && isDevice && playback.original.available) {
        resumeRef.current = element.currentTime || resumeRef.current;
        setQuality('original');
        return;
      }
      // A codec the browser cannot decode: drop to the transcoded ladder.
      if (isDirect) {
        resumeRef.current = element.currentTime || resumeRef.current;
        setQuality('auto');
        showToast(t(isDevice ? 'player.cachePlaybackFailed' : 'player.fileNeedsTranscoding'));
      } else {
        setError(t('player.playbackFailed'));
      }
    };

    element.addEventListener('timeupdate', onTime);
    element.addEventListener('progress', onTime);
    element.addEventListener('durationchange', onDuration);
    element.addEventListener('loadedmetadata', onDuration);
    element.addEventListener('play', onPlay);
    element.addEventListener('pause', onPause);
    element.addEventListener('waiting', onWaiting);
    element.addEventListener('playing', onPlaying);
    element.addEventListener('volumechange', onVolume);
    element.addEventListener('error', onError);
    element.addEventListener('ended', onEnded);

    return () => {
      element.removeEventListener('timeupdate', onTime);
      element.removeEventListener('progress', onTime);
      element.removeEventListener('durationchange', onDuration);
      element.removeEventListener('loadedmetadata', onDuration);
      element.removeEventListener('play', onPlay);
      element.removeEventListener('pause', onPause);
      element.removeEventListener('waiting', onWaiting);
      element.removeEventListener('playing', onPlaying);
      element.removeEventListener('volumechange', onVolume);
      element.removeEventListener('error', onError);
      element.removeEventListener('ended', onEnded);
    };
  }, [dragging, transport, isOriginal, playback.original.available, isDirect, isDevice, onEnded, showToast, onTimeProp, t]);

  // ------------------------------------------------------------ progress ----
  // Saves the position every few seconds while playing, and when leaving the page.
  usePlaybackProgress({ playing, onProgress, lastTimeRef, lastDurationRef, resumeRef });

  // ------------------------------------------------------------ captions ----
  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    const tracks = element.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      tracks[i].mode = i === captions ? 'showing' : 'disabled';
    }

    liftCues();

    const active = captions >= 0 ? tracks[captions] : null;
    if (!active) return;
    active.addEventListener('cuechange', liftCues);
    return () => active.removeEventListener('cuechange', liftCues);
  }, [captions, video.id, sourceKey, liftCues]);

  // ---------------------------------------------------------- interactions --

  /** Shows the controls, and hides them again after a few seconds of playing. */
  const armHide = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    setControlsVisible(true);
    hideTimer.current = window.setTimeout(() => {
      const element = videoRef.current;
      if (element && !element.paused && !dragging) setControlsVisible(false);
    }, CONTROL_HIDE_MS);
  }, [dragging]);

  useEffect(() => {
    armHide();
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [armHide, playing]);

  /**
   * Immediate visual confirmation of a play or pause, since with the big button
   * hidden — and especially with a fade running — nothing else changes on
   * screen at the moment of the click.
   */
  const showFlash = useCallback(
    (kind: 'play' | 'pause') => {
      if (playback.centerPlayButton) return;
      window.clearTimeout(flashTimer.current);
      setFlash({ kind, id: Date.now() });
      flashTimer.current = window.setTimeout(() => setFlash(null), 650);
    },
    [playback.centerPlayButton],
  );

  const cancelFade = useCallback((restoreVolume: boolean) => {
    const fade = fadeRef.current;
    if (!fade) return;
    window.clearInterval(fade.interval);
    window.clearTimeout(fade.deadline);
    fadeRef.current = null;
    if (restoreVolume && videoRef.current) videoRef.current.volume = fade.startVolume;
  }, []);

  const play = useCallback(() => {
    // Pressing play mid-fade means "never mind" — bring the sound straight back.
    cancelFade(true);
    showFlash('play');
    void videoRef.current?.play().catch(() => {});
  }, [cancelFade, showFlash]);

  /**
   * Pauses, easing the sound down first if the setting asks for it. The video
   * keeps playing during the fade so the picture does not freeze early.
   */
  const pause = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    showFlash('pause');
    const seconds = playback.fadeOutSeconds || 0;

    // Pause outright when there is nothing to fade, when a fade is already
    // running (a second press means "stop now"), or when the page is in the
    // background — timers crawl there and nobody is watching the fade anyway.
    if (
      seconds <= 0 ||
      element.muted ||
      element.volume === 0 ||
      fadeRef.current ||
      document.visibilityState === 'hidden'
    ) {
      cancelFade(true);
      element.pause();
      return;
    }

    const startVolume = element.volume;
    const durationMs = seconds * 1000;
    const startedAt = performance.now();

    const finish = () => {
      const fade = fadeRef.current;
      if (fade) {
        window.clearInterval(fade.interval);
        window.clearTimeout(fade.deadline);
      }
      fadeRef.current = null;
      element.pause();
      element.volume = startVolume;
    };

    const tick = () => {
      const progress = Math.min(1, Math.max(0, (performance.now() - startedAt) / durationMs));
      // volume throws outside [0, 1]; an overshoot here is what jammed the
      // earlier animation-frame version of this loop.
      element.volume = Math.min(1, Math.max(0, startVolume * (1 - progress)));
      if (progress >= 1) finish();
    };

    fadeRef.current = {
      interval: window.setInterval(tick, 30),
      // Even if the interval is throttled, the pause still lands on time.
      deadline: window.setTimeout(finish, durationMs + 50),
      startVolume,
    };
  }, [cancelFade, playback.fadeOutSeconds, showFlash]);

  /** Play or pause. */
  const togglePlay = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    // A second press while the sound is fading means "just stop now".
    if (element.paused) play();
    else pause();
  }, [play, pause]);

  // Never leave the element half-faded if the component goes away mid-fade.
  useEffect(() => () => cancelFade(true), [cancelFade]);

  /** Jumps forwards or backwards by some seconds. */
  const seekBy = useCallback(
    (delta: number) => {
      const element = videoRef.current;
      if (!element) return;
      const next = Math.min(Math.max(0, element.currentTime + delta), element.duration || Infinity);
      element.currentTime = next;
      setCurrent(next);
      setSeekFlash(delta > 0 ? 'right' : 'left');
      window.setTimeout(() => setSeekFlash(null), 480);
      armHide();
    },
    [armHide],
  );

  /** Jumps to a time. */
  const seekTo = useCallback((seconds: number) => {
    const element = videoRef.current;
    if (!element) return;
    element.currentTime = Math.max(0, Math.min(seconds, element.duration || seconds));
    setCurrent(element.currentTime);
    lastTimeRef.current = element.currentTime;
  }, []);

  const { fullscreen, fsNotice, toggleFullscreen } = useFullscreen({ containerRef, videoRef });

  // Lets the description's timestamps drive the player.
  useImperativeHandle(
    ref,
    () => ({
      seekTo: (seconds: number) => {
        seekTo(seconds);
        void videoRef.current?.play().catch(() => {});
        containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      },
      getPosition: () => ({ position: lastTimeRef.current, duration: lastDurationRef.current }),
    }),
    [seekTo],
  );

  useMediaSession({
    video,
    playback,
    seekBy,
    seekTo,
    play,
    pause,
    onPrevious,
    onNext,
    playing,
    current,
    duration,
    speed,
  });

  usePlayerKeyboardShortcuts({
    videoRef, seekStep: playback.seekStep, subtitleCount: video.subtitles.length, duration,
    onTogglePlay: togglePlay, onSeekBy: seekBy, onSeekTo: seekTo, onNext, onPrevious,
    onToggleFullscreen: toggleFullscreen, onToggleTheater, setCaptions, armHide,
  });

  // Chapter segments for the bar: one piece per stretch of the video, even
  // where chapters overlap. With no chapters the whole bar is one segment, so
  // the rendering path is the same either way.
  const flattened = useMemo(() => flattenChapters(video.chapters, duration), [video.chapters, duration]);
  const hasChapters = flattened.length > 0;
  const segments: Chapter[] = hasChapters
    ? flattened
    : [{ start: 0, end: Math.max(duration, 1), title: '', kind: 'chapter' }];
  const timeline = Math.max(duration, 1);
  const currentChapter = hasChapters ? chapterAt(segments, current) : null;
  const autoSkip = playback.sponsorAutoSkip === true;
  const activeSponsor =
    !autoSkip && playback.sponsorSkipPrompt !== false && currentChapter?.kind === 'sponsor' ? currentChapter : null;

  /** Jumps to the end of a sponsor segment. */
  const skipSponsor = (segment: Chapter) => {
    const element = videoRef.current;
    if (!element) return;
    const total = Number.isFinite(element.duration) && element.duration > 0 ? element.duration : duration;
    // Never jump past the end. A sponsor that runs to the very end lands a
    // hair before it, so the video finishes normally and "ended" still fires
    // for autoplay and the queue.
    seekTo(Math.min(segment.end, Math.max(0, total - 0.05)));
    armHide();
  };

  // Automatic skipping jumps a sponsor segment as playback enters it, and
  // offers a few seconds to undo. A segment that was undone is left to play,
  // and nothing jumps while the bar is being dragged or the video is paused.
  const [skipped, setSkipped] = useState<Chapter | null>(null);
  const keepSponsorRef = useRef<number | null>(null);
  const sponsorStart = currentChapter?.kind === 'sponsor' ? currentChapter.start : null;
  useEffect(() => {
    if (!autoSkip || dragging || !playing || sponsorStart === null || !currentChapter) return;
    if (keepSponsorRef.current === sponsorStart) return;
    skipSponsor(currentChapter);
    setSkipped(currentChapter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSkip, dragging, playing, sponsorStart]);

  useEffect(() => {
    if (!skipped) return;
    const timer = window.setTimeout(() => setSkipped(null), 5000);
    return () => window.clearTimeout(timer);
  }, [skipped]);

  // Skipping lands on a part of the video the server has usually not made yet,
  // which shows as a pause while it starts encoding there. So as a sponsor
  // segment comes up (or starts, when skipping is by button), the server is
  // asked to prepare the first few seconds after it. Direct play needs none.
  const warmedRef = useRef(new Set<string>());
  const skipping = autoSkip || playback.sponsorSkipPrompt !== false;
  const warmTarget = !skipping || isDirect
    ? null
    : currentChapter?.kind === 'sponsor'
      ? currentChapter
      : (segments.find(
          (segment) =>
            segment.kind === 'sponsor' && segment.start > current && segment.start - current <= WARM_AHEAD_SECONDS,
        ) ?? null);
  const warmAt = warmTarget && warmTarget.end < duration - 1 ? warmTarget.end : null;

  useEffect(() => {
    if (warmAt === null) return;
    const rendition = playingRendition();
    if (!rendition) return;
    const key = `${rendition}:${warmAt}`;
    if (warmedRef.current.has(key)) return;
    warmedRef.current.add(key);
    void api.post(`/api/stream/${video.id}/${rendition}/warm`, { time: warmAt }).catch(() => {});
    // playingRendition reads refs; the level it reports is checked again each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warmAt, video.id, current]);

  /** The transcoded quality being played, as the server names it, or null when unknown. */
  function playingRendition(): string | null {
    if (isAudio) return 'audio';
    if (isDirect || isOriginal) return null;
    const hls = hlsRef.current;
    if (hls) {
      const level = hls.levels[hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel];
      return level ? (playback.renditions.find((r) => r.size === levelSize(level))?.id ?? null) : null;
    }
    return quality !== 'auto' && quality !== 'original' ? quality : null;
  }

  /** "Undo" after an automatic skip: goes back and lets that segment play. */
  const unskipSponsor = (segment: Chapter) => {
    keepSponsorRef.current = segment.start;
    setSkipped(null);
    seekTo(segment.start);
    armHide();
  };

  // Scrub bar dragging (pointer events cover mouse and touch alike).
  const scrubRef = useRef<HTMLDivElement>(null);

  /** The video time under a pointer position on the bar. */
  const positionFromEvent = (clientX: number): number => {
    const rect = scrubRef.current?.getBoundingClientRect();
    if (!rect || !duration) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const onScrubDown = (event: ReactPointerEvent) => {
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setDragging(true);
    const next = positionFromEvent(event.clientX);
    setCurrent(next);
  };

  /** Hovering shows the time and chapter there; dragging moves the playhead. */
  const onScrubMove = (event: ReactPointerEvent) => {
    const time = positionFromEvent(event.clientX);
    const rect = scrubRef.current?.getBoundingClientRect();
    if (rect) {
      const chapter = chapterAt(segments, time);
      setScrubHover({
        x: Math.min(rect.width, Math.max(0, event.clientX - rect.left)),
        time,
        title: chapter?.title ?? '',
      });
    }
    if (dragging) setCurrent(time);
  };

  /** Letting go of the bar seeks there. */
  const onScrubUp = (event: ReactPointerEvent) => {
    if (!dragging) return;
    const next = positionFromEvent(event.clientX);
    setDragging(false);
    seekTo(next);
    armHide();
  };

  const { brightness, gestureHud, onSurfacePointer, onSurfaceMove, onSurfaceUp, onSurfaceCancel } = usePlayerGestures({
    containerRef,
    videoRef,
    menuOpen: Boolean(menu),
    seekStep: playback.seekStep,
    gestureVolume: playback.gestureVolume,
    gestureBrightness: playback.gestureBrightness,
    fullscreen,
    clamp01,
    togglePlay,
    seekBy,
    armHide,
    setControlsVisible,
  });

  // ---------------------------------------------------------------- render --

  // The quality button's text, e.g. "Auto (1080p)".
  const originalSize = shortSide(playback.original.width, playback.original.height);
  const currentQualityLabel = quality === 'auto'
    ? autoLevelLabel ? `${t('player.auto')} (${autoLevelLabel})` : t('player.auto')
    : quality === 'original' ? t('player.original')
      : quality === 'device' ? t('player.cached')
        : quality === 'audio' ? t('player.audioOnly')
          : quality;

  const playedPercent = duration ? (current / duration) * 100 : 0;
  const bufferedEnd = buffered;

  // Layers, bottom to top: the video, overlays (big button, sponsor skip,
  // gesture display, flashes, stats, messages), the control bar, then menus.
  return (
    <div
      ref={containerRef}
      className={`player ${styleScope}${fullscreen ? ' fullscreen' : ''}${
        fsNotice ? ' fs-notice' : ''
      }${fullscreen && playing && !controlsVisible ? ' hide-cursor' : ''}${
        playing && !controlsVisible ? ' controls-hidden' : ''
      } player-sticky`}
      onPointerDown={onSurfacePointer}
      onPointerMove={onSurfaceMove}
      onPointerUp={onSurfaceUp}
      onPointerCancel={onSurfaceCancel}
      onMouseMove={armHide}
      onMouseLeave={() => playing && setControlsVisible(false)}
    >
      <style>{`.${styleScope} video::cue{font-size:${cueFontPx}px;}`}</style>

      <video
        ref={videoRef}
        playsInline
        style={
          brightness < 1
            ? { filter: `brightness(${MIN_BRIGHTNESS + brightness * (1 - MIN_BRIGHTNESS)})` }
            : undefined
        }
        preload="metadata"
        poster={video.hasThumb ? urls.videoThumb(video.id, 1280) : undefined}
      >
        {video.subtitles.map((track) => (
          <track
            key={track.index}
            kind="subtitles"
            label={track.label}
            srcLang={track.lang === 'und' ? undefined : track.lang}
            src={urls.subtitle(video.id, track.index)}
            onLoad={liftCues}
          />
        ))}
      </video>

      <PlayerOverlays
        video={video}
        playback={playback}
        isAudio={isAudio}
        seekFlash={seekFlash}
        controlsVisible={controlsVisible}
        playing={playing}
        waiting={waiting}
        onTogglePlay={togglePlay}
        activeSponsor={activeSponsor}
        skipped={skipped}
        onSkipSponsor={skipSponsor}
        onUnskipSponsor={unskipSponsor}
        gestureHud={gestureHud}
        flash={flash}
        statsOpen={statsOpen}
        videoRef={videoRef}
        hlsRef={hlsRef}
        qualityLabel={currentQualityLabel}
        isDirect={isDirect}
        playingRendition={playingRendition}
        fileBitrate={isOriginal && !transport && video.size && video.duration ? (video.size * 8) / video.duration : null}
        codec={isOriginal && !transport ? video.vcodec : isAudio || isDevice ? null : 'h264'}
        onCloseStats={() => setStatsOpen(false)}
        toast={toast}
        error={error}
      />

      {/* ---- the control bar: progress bar, then the buttons ---- */}
      <div className={`player-overlay${controlsVisible || !playing ? ' visible' : ''}`}>
        <div className="player-controls">
          <PlayerTimeline
            scrubRef={scrubRef}
            dragging={dragging}
            duration={duration}
            current={current}
            hasChapters={hasChapters}
            segments={segments}
            bufferedEnd={bufferedEnd}
            timeline={timeline}
            playedPercent={playedPercent}
            scrubHover={scrubHover}
            clamp01={clamp01}
            chapterAt={chapterAt}
            onPointerDown={onScrubDown}
            onPointerMove={onScrubMove}
            onPointerUp={onScrubUp}
            onClearHover={() => setScrubHover(null)}
          />

          {/* Buttons: previous, play, next, volume, time and chapter, then the right-hand group */}
          <PlayerControls
            trackButtons={trackButtons} onPrevious={onPrevious} onNext={onNext} playing={playing} onTogglePlay={togglePlay}
            muted={muted} volume={volume}
            onToggleMute={() => { const element = videoRef.current; if (element) element.muted = !element.muted; }}
            onVolumeChange={(value) => { const element = videoRef.current; if (!element) return; element.volume = value; element.muted = value === 0; }}
            current={current} duration={duration} chapter={currentChapter} video={video} captions={captions}
            onOpenMenu={openMenu} qualityLabel={currentQualityLabel} narrow={narrow}
            onPictureInPicture={() => { const element = videoRef.current; if (document.pictureInPictureElement) void document.exitPictureInPicture(); else void element?.requestPictureInPicture?.().catch(() => {}); }}
            onToggleTheater={onToggleTheater} theater={theater} fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen}
          />
        </div>
      </div>

      <PlayerMenus
        menu={menu}
        fromRoot={fromRoot}
        video={video}
        playback={playback}
        offline={offline}
        quality={quality}
        qualityLabel={currentQualityLabel}
        autoLevelLabel={autoLevelLabel}
        originalSize={originalSize}
        speed={speed}
        captions={captions}
        statsOpen={statsOpen}
        onOpenSubmenu={openSubmenu}
        onBackToRoot={() => setMenu('root')}
        onToggleStats={toggleStats}
        onSwitchQuality={switchQuality}
        onSelectSpeed={selectSpeed}
        onSelectCaptions={selectCaptions}
      />
    </div>
  );

  /** Opens a menu from its button, or closes it if it is already open. */
  function openMenu(tab: Exclude<MenuTab, null>) {
    setFromRoot(false);
    setMenu(menu === tab ? null : tab);
  }

  /** Opens one of the combined menu's entries, with a way back to it. */
  function openSubmenu(tab: Exclude<MenuTab, null>) {
    setFromRoot(true);
    setMenu(tab);
  }

  /** Toggles diagnostics and closes the menu that contained the action. */
  function toggleStats() {
    setStatsOpen((open) => !open);
    setMenu(null);
  }

  /** Applies a speed chosen from the menu. */
  function selectSpeed(next: number) {
    const element = videoRef.current;
    if (element) element.playbackRate = next;
    setSpeed(next);
    setMenu(null);
  }

  /** Enables or disables the subtitle track chosen from the menu. */
  function selectCaptions(next: number) {
    setCaptions(next);
    setMenu(null);
  }

  /** Changes quality, carrying on from the same point (and playing if it was). */
  function switchQuality(next: string) {
    const element = videoRef.current;
    if (element && element.currentTime > 0) resumeRef.current = element.currentTime;
    const wasPlaying = element ? !element.paused : false;
    setQuality(next);
    setMenu(null);
    if (wasPlaying) {
      window.setTimeout(() => void videoRef.current?.play().catch(() => {}), 120);
    }
  }
});

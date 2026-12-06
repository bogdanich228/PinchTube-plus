import { useEffect } from 'react';
import type { VideoDto, WatchPayload } from '../../../shared/api/types';
import { urls } from '../../../shared/api/types';
import { DISPLAY_NAME } from '../../../shared/brand';

type MediaSessionNavigator = Navigator & { mediaSession?: MediaSession };

/** Lock-screen / notification buttons the player may handle. */
const MEDIA_SESSION_ACTIONS = [
  'play',
  'pause',
  'seekbackward',
  'seekforward',
  'seekto',
  'previoustrack',
  'nexttrack',
];

interface UseMediaSessionOptions {
  video: VideoDto;
  playback: WatchPayload['playback'];
  seekBy: (delta: number) => void;
  seekTo: (seconds: number) => void;
  play: () => void;
  pause: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  playing: boolean;
  current: number;
  duration: number;
  speed: number;
}

/** Synchronizes the existing player callbacks and metadata with Media Session. */
export function useMediaSession({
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
}: UseMediaSessionOptions) {
  // Lock screen, notification shade and Android Auto. Which buttons appear is
  // decided by which handlers are registered, so previous/next are only set
  // when there is somewhere to go.
  useEffect(() => {
    const session = (navigator as MediaSessionNavigator).mediaSession;
    if (!session) return;

    const step = playback.seekStep || 10;

    try {
      const Metadata = window.MediaMetadata;
      if (Metadata) {
        session.metadata = new Metadata({
          title: video.title,
          artist: video.channelTitle,
          album: DISPLAY_NAME,
          artwork: video.hasThumb
            ? [256, 384, 512].map((width) => ({
                src: urls.videoThumb(video.id, width),
                sizes: `${width}x${Math.round((width * 9) / 16)}`,
              }))
            : [],
        });
      }
    } catch {
      /* metadata is a nicety, never worth breaking playback over */
    }

    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        /* this platform does not offer that button */
      }
    };

    set('play', play);
    set('pause', pause);
    set('seekbackward', (details) => seekBy(-(details?.seekOffset || step)));
    set('seekforward', (details) => seekBy(details?.seekOffset || step));
    set('seekto', (details) => {
      if (typeof details?.seekTime === 'number') seekTo(details.seekTime);
    });
    // null removes a button rather than leaving a dead one on screen.
    set('previoustrack', onPrevious ?? null);
    set('nexttrack', onNext ?? null);

    return () => {
      for (const action of MEDIA_SESSION_ACTIONS) set(action, null);
    };
  }, [video, playback.seekStep, seekBy, seekTo, play, pause, onPrevious, onNext]);

  // Tells the lock screen whether we are playing.
  useEffect(() => {
    const session = (navigator as MediaSessionNavigator).mediaSession;
    if (session) session.playbackState = playing ? 'playing' : 'paused';
  }, [playing]);

  // Feeds the scrubber and elapsed time in the notification.
  useEffect(() => {
    const session = (navigator as MediaSessionNavigator).mediaSession;
    if (!session || typeof session.setPositionState !== 'function') return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      session.setPositionState({
        duration,
        playbackRate: speed,
        position: Math.min(Math.max(0, current), duration),
      });
    } catch {
      /* throws if the numbers disagree while a source is switching */
    }
  }, [current, duration, speed]);
}

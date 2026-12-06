import { useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent, type SetStateAction } from 'react';

/** Dimmest the brightness swipe goes; the top of the bar is the picture as encoded. */
export const MIN_BRIGHTNESS = 0.2;
/** A swipe over this share of the player's height covers the whole range. */
const GESTURE_TRAVEL = 0.75;
/** Movement before a touch counts as a swipe rather than a tap. */
const GESTURE_SLOP_PX = 12;
/**
 * Survives moving between videos, so a picture dimmed for night viewing stays
 * dim; resets on reload so it is never stuck dark the next day.
 */
let sessionBrightness = 1;

type GestureKind = 'volume' | 'brightness';

/** A finger on the picture, followed to tell a tap from a swipe. */
interface TouchTrack {
  id: number;
  x: number;
  y: number;
  side: 'left' | 'right';
  mode: 'pending' | 'scroll' | GestureKind;
  startValue: number;
  height: number;
}

interface UsePlayerGesturesOptions {
  containerRef: { current: HTMLDivElement | null };
  videoRef: { current: HTMLVideoElement | null };
  menuOpen: boolean;
  seekStep?: number;
  gestureVolume?: boolean;
  gestureBrightness?: boolean;
  fullscreen: boolean;
  clamp01: (value: number) => number;
  togglePlay: () => void;
  seekBy: (delta: number) => void;
  armHide: () => void;
  setControlsVisible: Dispatch<SetStateAction<boolean>>;
}

/** Handles taps and fullscreen volume/brightness swipes on the player surface. */
export function usePlayerGestures({
  containerRef,
  videoRef,
  menuOpen,
  seekStep,
  gestureVolume,
  gestureBrightness,
  fullscreen,
  clamp01,
  togglePlay,
  seekBy,
  armHide,
  setControlsVisible,
}: UsePlayerGesturesOptions) {
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | null }>({ time: 0, side: null });
  /** The finger currently on the picture, while it might still become a swipe. */
  const touchRef = useRef<TouchTrack | null>(null);
  const [gestureHud, setGestureHud] = useState<{ kind: GestureKind; value: number } | null>(null);
  const hudTimer = useRef(0);
  const [brightness, setBrightness] = useState(sessionBrightness);

  // Tap to toggle controls, double-tap either side to skip.
  const tapAt = (side: 'left' | 'right', pointerType: string) => {
    const now = Date.now();
    const last = lastTapRef.current;

    if (now - last.time < 300 && last.side === side) {
      lastTapRef.current = { time: 0, side: null };
      seekBy(side === 'left' ? -(seekStep || 10) : seekStep || 10);
      return;
    }
    lastTapRef.current = { time: now, side };

    if (pointerType === 'mouse') {
      togglePlay();
    } else {
      setControlsVisible((visible) => !visible);
      armHide();
    }
  };

  /** Which half of the picture a touch is on. */
  const sideOf = (clientX: number): 'left' | 'right' => {
    const rect = containerRef.current?.getBoundingClientRect();
    return rect && clientX - rect.left < rect.width / 2 ? 'left' : 'right';
  };

  const onSurfacePointer = (event: ReactPointerEvent) => {
    // A press that only closes an open menu does nothing else.
    if (menuOpen) return;
    if (
      (event.target as HTMLElement).closest(
        '.player-controls, .player-menu, .player-bigplay, .sponsor-skip',
      )
    ) {
      return;
    }

    // A mouse click acts straight away. A finger is only a tap once it lifts
    // without having moved — until then it might be a swipe.
    if (event.pointerType === 'mouse') {
      tapAt(sideOf(event.clientX), 'mouse');
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    touchRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      side: sideOf(event.clientX),
      mode: 'pending',
      startValue: 0,
      height: rect?.height || 300,
    };
  };

  /** Sets the volume or brightness from a swipe. */
  const applyGesture = (kind: GestureKind, value: number) => {
    if (kind === 'volume') {
      const element = videoRef.current;
      if (element) {
        element.volume = value;
        element.muted = value === 0;
      }
    } else {
      sessionBrightness = value;
      setBrightness(value);
    }
    window.clearTimeout(hudTimer.current);
    setGestureHud({ kind, value });
  };

  const onSurfaceMove = (event: ReactPointerEvent) => {
    const track = touchRef.current;
    if (!track || track.id !== event.pointerId) return;

    if (track.mode === 'pending') {
      const dx = event.clientX - track.x;
      const dy = event.clientY - track.y;
      if (Math.abs(dx) < GESTURE_SLOP_PX && Math.abs(dy) < GESTURE_SLOP_PX) return;

      const kind: GestureKind = track.side === 'right' ? 'volume' : 'brightness';
      const enabled = kind === 'volume' ? gestureVolume : gestureBrightness;
      const vertical = Math.abs(dy) > Math.abs(dx) * 1.3;

      // Gestures are fullscreen-only, so outside it the page keeps scrolling.
      if (!fullscreen || !vertical || enabled === false) {
        track.mode = 'scroll';
        return;
      }

      const element = videoRef.current;
      track.mode = kind;
      track.startValue =
        kind === 'volume' ? (element && !element.muted ? element.volume : 0) : brightness;
      // Measure from here, so the bar does not jump by the slop distance.
      track.y = event.clientY;
      try {
        containerRef.current?.setPointerCapture(event.pointerId);
      } catch {
        /* capture is a nicety */
      }
    }

    if (track.mode === 'volume' || track.mode === 'brightness') {
      const delta = -(event.clientY - track.y) / (track.height * GESTURE_TRAVEL);
      applyGesture(track.mode, clamp01(track.startValue + delta));
    }
  };

  const endGesture = () => {
    window.clearTimeout(hudTimer.current);
    hudTimer.current = window.setTimeout(() => setGestureHud(null), 700);
  };

  const onSurfaceUp = (event: ReactPointerEvent) => {
    const track = touchRef.current;
    if (!track || track.id !== event.pointerId) return;
    touchRef.current = null;

    if (track.mode === 'volume' || track.mode === 'brightness') {
      endGesture();
      return;
    }
    if (track.mode === 'pending') tapAt(track.side, event.pointerType);
  };

  const onSurfaceCancel = (event: ReactPointerEvent) => {
    const track = touchRef.current;
    if (!track || track.id !== event.pointerId) return;
    touchRef.current = null;
    if (track.mode === 'volume' || track.mode === 'brightness') endGesture();
  };

  return { brightness, gestureHud, onSurfacePointer, onSurfaceMove, onSurfaceUp, onSurfaceCancel };
}

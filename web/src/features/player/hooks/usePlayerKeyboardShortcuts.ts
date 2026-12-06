import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';

interface Options {
  videoRef: RefObject<HTMLVideoElement | null>;
  seekStep: number | undefined;
  subtitleCount: number;
  duration: number;
  onTogglePlay: () => void;
  onSeekBy: (seconds: number) => void;
  onSeekTo: (seconds: number) => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onToggleFullscreen: () => void;
  onToggleTheater?: () => void;
  setCaptions: Dispatch<SetStateAction<number>>;
  armHide: () => void;
}

/** Registers the player's document-level keyboard contract. */
export function usePlayerKeyboardShortcuts({
  videoRef, seekStep, subtitleCount, duration, onTogglePlay, onSeekBy, onSeekTo,
  onNext, onPrevious, onToggleFullscreen, onToggleTheater, setCaptions, armHide,
}: Options): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const step = seekStep || 10;
      switch (event.key) {
        case ' ': case 'k': event.preventDefault(); onTogglePlay(); break;
        case 'ArrowLeft': event.preventDefault(); onSeekBy(-step); break;
        case 'ArrowRight': event.preventDefault(); onSeekBy(step); break;
        case 'j': onSeekBy(-30); break;
        case 'N': onNext?.(); break;
        case 'P': onPrevious?.(); break;
        case 'l': onSeekBy(30); break;
        case 'f': onToggleFullscreen(); break;
        case 't': onToggleTheater?.(); break;
        case 'm': if (videoRef.current) videoRef.current.muted = !videoRef.current.muted; break;
        case 'c': setCaptions((value) => (value >= 0 ? -1 : subtitleCount ? 0 : -1)); break;
        default:
          if (/^[0-9]$/.test(event.key) && duration) onSeekTo((Number(event.key) / 10) * duration);
      }
      armHide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [armHide, duration, onNext, onPrevious, onSeekBy, onSeekTo, onToggleFullscreen, onTogglePlay, onToggleTheater, seekStep, setCaptions, subtitleCount, videoRef]);
}

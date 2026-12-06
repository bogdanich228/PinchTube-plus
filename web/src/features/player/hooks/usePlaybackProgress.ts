import { useCallback, useEffect, useRef } from 'react';

/** How often the position is saved while playing. */
const PROGRESS_INTERVAL_MS = 10_000;

interface UsePlaybackProgressOptions {
  playing: boolean;
  onProgress: (position: number, duration: number) => void;
  lastTimeRef: { current: number };
  lastDurationRef: { current: number };
  resumeRef: { current: number };
}

/** Saves the current playback position periodically and before the page goes away. */
export function usePlaybackProgress({
  playing,
  onProgress,
  lastTimeRef,
  lastDurationRef,
  resumeRef,
}: UsePlaybackProgressOptions) {
  const progressTimer = useRef<number | null>(null);

  const report = useCallback(() => {
    const position = lastTimeRef.current;
    const total = lastDurationRef.current;
    if (!(total > 0) || !(position > 0)) return;
    resumeRef.current = position;
    onProgress(position, total);
  }, [onProgress]);

  useEffect(() => {
    if (!playing) return;
    progressTimer.current = window.setInterval(report, PROGRESS_INTERVAL_MS);
    return () => {
      if (progressTimer.current) window.clearInterval(progressTimer.current);
      progressTimer.current = null;
    };
  }, [playing, report]);

  useEffect(() => {
    const flush = () => report();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      flush();
    };
  }, [report]);
}

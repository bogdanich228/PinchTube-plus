import { useCallback, useEffect, useState } from 'react';

interface UseFullscreenOptions {
  containerRef: { current: HTMLDivElement | null };
  videoRef: { current: HTMLVideoElement | null };
}

/** Synchronizes the player container and its controls with browser fullscreen. */
export function useFullscreen({ containerRef, videoRef }: UseFullscreenOptions) {
  // The browser's own "exit fullscreen" notice sits along the bottom edge for a
  // few seconds; the control bar steps up out of its way until it has gone.
  const [fsNotice, setFsNotice] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  /** Enters or leaves fullscreen. */
  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    const element = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    if (container?.requestFullscreen) {
      void container.requestFullscreen().catch(() => {});
    } else if (element?.webkitEnterFullscreen) {
      // iPhone can only fullscreen the video element itself.
      element.webkitEnterFullscreen();
    }
  }, []);

  // Follows fullscreen changes, however they were made (button, Esc, phone rotation...).
  useEffect(() => {
    let timer = 0;
    const onChange = () => {
      const entered = Boolean(document.fullscreenElement);
      setFullscreen(entered);
      window.clearTimeout(timer);
      setFsNotice(entered);
      if (entered) timer = window.setTimeout(() => setFsNotice(false), 6000);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, []);

  return { fullscreen, fsNotice, toggleFullscreen };
}

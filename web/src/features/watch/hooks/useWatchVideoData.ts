import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../shared/api/client';
import type { WatchPayload } from '../../../shared/api/types';
import { useI18n } from '../../../shared/i18n';

/** Loads the watch payload and owns the watched/progress mutations for one video. */
export function useWatchVideoData(id: string, setExpanded: (expanded: boolean) => void, shortsRevision?: string) {
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const [data, setData] = useState<WatchPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [watched, setWatched] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(null);
    setExpanded(false);
    window.scrollTo({ top: 0 });

    api
      .get<WatchPayload>(`/api/videos/${id}`, { signal: controller.signal })
      .then((payload) => {
        if (controller.signal.aborted) return;
        setData(payload);
        setWatched(payload.video.progress.watched);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err?.status === 415) setError(tRef.current('index.reason.invalidMedia'));
        else if (err?.status === 404) setError(tRef.current('watch.loadFailed'));
        else setError(err?.message ?? tRef.current('watch.loadFailed'));
      });

    return () => {
      controller.abort();
    };
  }, [id, shortsRevision]);

  const onProgress = useCallback(
    (position: number, duration: number) => {
      void api.postKeepalive(`/api/videos/${id}/progress`, { position, duration }).catch(() => {});
    },
    [id],
  );

  const toggleWatched = async () => {
    const value = !watched;
    setWatched(value);
    await api.post(`/api/videos/${id}/watched`, { watched: value }).catch(() => {});
  };

  return { data, setData, error, watched, setWatched, onProgress, toggleWatched };
}

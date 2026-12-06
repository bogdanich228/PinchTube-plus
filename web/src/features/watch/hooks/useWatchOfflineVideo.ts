import { useEffect, useRef, useState } from 'react';
import {
  getOffline,
  offlineSource,
  useDownloadTask,
  useOfflineVersion,
  type OfflineVideo,
} from '../../downloads/offline';

/** How long to wait for browser storage to say whether a video is cached before streaming it. */
const OFFLINE_CHECK_MS = 3000;

/** Resolves a browser-cached copy into the address the player can consume. */
export function useWatchOfflineVideo(id: string, userId: number | null) {
  const offlineVersion = useOfflineVersion();
  const downloadTask = useDownloadTask(id);
  const [saved, setSaved] = useState<OfflineVideo | null>(null);
  const [device, setDevice] = useState<{ url: string; label: string } | null | undefined>(undefined);
  /** The address handed to the player, kept until the stored copy itself changes. */
  const deviceRef = useRef<{ key: string; savedAt: number; url: string } | null>(null);
  const checkedKey = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const key = `${userId}:${id}`;
    const forget = () => {
      if (deviceRef.current) URL.revokeObjectURL(deviceRef.current.url);
      deviceRef.current = null;
    };
    // A different video: start from "not checked yet" so the player waits.
    if (checkedKey.current !== key) {
      checkedKey.current = key;
      forget();
      setSaved(null);
      setDevice(undefined);
    }
    void (async () => {
      // Never hold the player back for long over browser storage: if it does
      // not answer quickly, stream instead.
      const meta =
        userId === null
          ? null
          : await Promise.race([
              getOffline(userId, id),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), OFFLINE_CHECK_MS)),
            ]).catch(() => null);
      if (cancelled) return;
      // Something else was stored or removed, but not this video's copy: keep
      // the address the player already has.
      const current = deviceRef.current;
      if (meta && current && current.savedAt === meta.savedAt) {
        setSaved(meta);
        return;
      }
      const source = meta && userId !== null ? await offlineSource(userId, id).catch(() => null) : null;
      if (cancelled) {
        if (source) URL.revokeObjectURL(source.url);
        return;
      }
      forget();
      if (meta && source) deviceRef.current = { key, savedAt: meta.savedAt, url: source.url };
      setSaved(meta);
      setDevice(source);
    })();
    return () => {
      cancelled = true;
    };
  }, [id, userId, offlineVersion]);

  // Let go of the stored copy's address when leaving the page.
  useEffect(
    () => () => {
      if (deviceRef.current) URL.revokeObjectURL(deviceRef.current.url);
    },
    [],
  );

  return { saved, device, downloadTask };
}

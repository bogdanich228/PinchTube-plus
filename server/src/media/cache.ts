import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../config.js';
import { getSettings } from '../modules/settings/settings.service.js';

/** One quality of one video in the cache. */
export interface CacheEntry {
  dir: string;
  bytes: number;
  lastAccess: number;
}

/** Total size of a folder's files, including sub-folders. */
async function dirSize(dir: string): Promise<number> {
  let total = 0;
  let entries: string[];
  try {
    entries = await fsp.readdir(dir);
  } catch {
    return 0;
  }
  for (const name of entries) {
    try {
      const st = await fsp.lstat(path.join(dir, name));
      if (st.isFile()) total += st.size;
      else if (st.isDirectory()) total += await dirSize(path.join(dir, name));
    } catch {
      /* file vanished mid-walk */
    }
  }
  return total;
}

/** Every <videoId>/<rendition> folder currently in the transcode cache. */
export async function listCacheEntries(): Promise<CacheEntry[]> {
  const out: CacheEntry[] = [];
  let videoDirs: string[];
  try {
    videoDirs = await fsp.readdir(paths.transcodeCache);
  } catch {
    return out;
  }

  for (const videoId of videoDirs) {
    const videoDir = path.join(paths.transcodeCache, videoId);
    let rends: string[];
    try {
      const st = await fsp.lstat(videoDir);
      if (!st.isDirectory()) continue;
      rends = await fsp.readdir(videoDir);
    } catch {
      continue;
    }
    for (const rendition of rends) {
      const dir = path.join(videoDir, rendition);
      try {
        const st = await fsp.lstat(dir);
        if (!st.isDirectory()) continue;
        out.push({ dir, bytes: await dirSize(dir), lastAccess: st.mtimeMs });
      } catch {
        /* removed while listing */
      }
    }
  }
  return out;
}

/** How much space the transcode cache takes, for the settings page. */
export async function cacheSizeBytes(): Promise<number> {
  const entries = await listCacheEntries();
  return entries.reduce((sum, e) => sum + e.bytes, 0);
}

// Keep recently watched renditions between segment requests even under size pressure.
const PLAYBACK_GRACE_MS = 90_000;
const IDLE_MS = 10 * 60_000;
const readers = new Map<string, number>();

/** Pin the rendition until the request or producer has finished using it. */
export function holdCacheDir(dir: string): () => void {
  readers.set(dir, (readers.get(dir) ?? 0) + 1);
  return () => {
    const remaining = readers.get(dir)! - 1;
    if (remaining > 0) readers.set(dir, remaining);
    else {
      readers.delete(dir);
      const now = new Date();
      try { fs.utimesSync(dir, now, now); } catch { /* no cached output */ }
    }
  };
}

export async function evictCache(): Promise<number> {
  const limitBytes = getSettings().transcode.cacheSizeGb * 1024 * 1024 * 1024;
  const entries = await listCacheEntries();
  let total = entries.reduce((sum, e) => sum + e.bytes, 0);

  entries.sort((a, b) => a.lastAccess - b.lastAccess);

  let freed = 0;
  for (const entry of entries) {
    if (readers.has(entry.dir)) continue;
    try {
      // Check and detach synchronously so a new reader cannot acquire this path
      // between the final idle check and removal. Delete the contents asynchronously.
      const idle = Date.now() - fs.statSync(entry.dir).mtimeMs;
      if (idle < IDLE_MS && (total <= limitBytes || idle < PLAYBACK_GRACE_MS)) continue;
      const trash = path.join(paths.transcodeCache, '.purge-' + randomUUID());
      fs.renameSync(entry.dir, trash);
      await fsp.rm(trash, { recursive: true, force: true });
      total -= entry.bytes;
      freed += entry.bytes;
      await fsp.rmdir(path.dirname(entry.dir)).catch(() => {});
    } catch {
      /* nothing we can do about a locked folder */
    }
  }
  return freed;
}

export async function clearTranscodeCache(): Promise<void> {
  await fsp.rm(paths.transcodeCache, { recursive: true, force: true });
  await fsp.mkdir(paths.transcodeCache, { recursive: true });
}

/** Deletes every resized image and generated thumbnail; they are remade when needed. */
export async function clearImageCache(): Promise<void> {
  await fsp.rm(paths.imageCache, { recursive: true, force: true });
  await fsp.mkdir(paths.imageCache, { recursive: true });
}

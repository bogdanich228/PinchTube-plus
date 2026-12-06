import { api } from '../../shared/api/client';
import { DISPLAY_NAME } from '../../shared/brand';

/** Metadata for one browser-cached video; its bytes live in separate stores. */
export interface OfflineVideo {
  key: string;
  userId: number;
  videoId: string;
  title: string;
  channelTitle: string;
  channelId?: string;
  aired?: number | null;
  quality: string;
  qualityLabel: string;
  mime: string;
  size: number;
  pieces: number;
  whole?: boolean;
  savedAt: number;
}

const DB_NAME = 'pinchtube-offline';
let dbPromise: Promise<IDBDatabase> | null = null;

export const keyOf = (userId: number, videoId: string) => `${userId}:${videoId}`;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser cannot store videos'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      const has = (name: string) => db.objectStoreNames.contains(name);
      if (!has('videos')) db.createObjectStore('videos', { keyPath: 'key' });
      if (!has('pieces')) db.createObjectStore('pieces', { keyPath: ['key', 'index'] });
      if (!has('files')) db.createObjectStore('files', { keyPath: 'key' });
    };
    request.onblocked = () => reject(new Error(`Close any other ${DISPLAY_NAME} tabs to use downloads`));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open storage'));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

export async function run<T>(
  stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const request = work(tx);
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error ?? new Error('Storage failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Storage failed'));
  });
}

export const piecesOf = (key: string) => IDBKeyRange.bound([key, 0], [key, Number.MAX_SAFE_INTEGER]);

export async function listOffline(userId: number): Promise<OfflineVideo[]> {
  const all = (await run<OfflineVideo[]>(['videos'], 'readonly', (tx) => tx.objectStore('videos').getAll())) ?? [];
  return all.filter((video) => video.userId === userId).sort((a, b) => b.savedAt - a.savedAt);
}

export async function getOffline(userId: number, videoId: string): Promise<OfflineVideo | null> {
  return (await run<OfflineVideo>(['videos'], 'readonly', (tx) => tx.objectStore('videos').get(keyOf(userId, videoId)))) ?? null;
}

export async function deleteOffline(userId: number, videoId: string): Promise<void> {
  const key = keyOf(userId, videoId);
  await run(['videos', 'pieces', 'files'], 'readwrite', (tx) => {
    tx.objectStore('videos').delete(key);
    tx.objectStore('pieces').delete(piecesOf(key));
    tx.objectStore('files').delete(key);
  });
}

export async function deleteAllOffline(userId: number): Promise<void> {
  const keys = (await listOffline(userId)).map((video) => video.key);
  if (!keys.length) return;
  await run(['videos', 'pieces', 'files'], 'readwrite', (tx) => {
    for (const key of keys) {
      tx.objectStore('videos').delete(key);
      tx.objectStore('pieces').delete(piecesOf(key));
      tx.objectStore('files').delete(key);
    }
  });
}

export async function completeDetails(videos: OfflineVideo[]): Promise<OfflineVideo[]> {
  const missing = videos.filter((video) => !video.channelId);
  if (!missing.length) return videos;
  const filled = new Map<string, OfflineVideo>();
  await Promise.all(missing.map(async (video) => {
    try {
      const data = await api.get<{ video: { channelId: string; channelTitle: string; aired: number | null } }>(`/api/videos/${encodeURIComponent(video.videoId)}`);
      filled.set(video.key, { ...video, channelId: data.video.channelId, channelTitle: data.video.channelTitle, aired: data.video.aired });
    } catch { /* retry when the server is available */ }
  }));
  if (!filled.size) return videos;
  await run(['videos'], 'readwrite', (tx) => { for (const video of filled.values()) tx.objectStore('videos').put(video); }).catch(() => {});
  return videos.map((video) => filled.get(video.key) ?? video);
}

export async function joinPieces(key: string, count: number, mime: string): Promise<Blob | null> {
  const pieces = (await run<{ index: number; blob: Blob }[]>(['pieces'], 'readonly', (tx) => tx.objectStore('pieces').getAll(piecesOf(key)))) ?? [];
  if (pieces.length !== count) return null;
  pieces.sort((a, b) => a.index - b.index);
  return new Blob(pieces.map((piece) => piece.blob), { type: mime });
}

export async function storeWhole(video: OfflineVideo, blob: Blob): Promise<void> {
  await run(['files', 'videos'], 'readwrite', (tx) => {
    tx.objectStore('files').put({ key: video.key, blob });
    tx.objectStore('videos').put({ ...video, whole: true });
  });
  await run(['pieces'], 'readwrite', (tx) => { tx.objectStore('pieces').delete(piecesOf(video.key)); });
}

async function wholeFile(key: string): Promise<Blob | null> {
  return ((await run<{ key: string; blob: Blob }>(['files'], 'readonly', (tx) => tx.objectStore('files').get(key)))?.blob) ?? null;
}

const joining = new Map<string, Promise<Blob | null>>();
async function joinedCopy(video: OfflineVideo): Promise<Blob | null> {
  const joined = await joinPieces(video.key, video.pieces, video.mime);
  if (!joined) return null;
  try { await storeWhole(video, joined); return await wholeFile(video.key); } catch { return joined; }
}

export function joinOldCopy(video: OfflineVideo): Promise<Blob | null> {
  let work = joining.get(video.key);
  if (!work) {
    work = joinedCopy(video).finally(() => joining.delete(video.key));
    joining.set(video.key, work);
  }
  return work;
}

export async function offlineSource(userId: number, videoId: string): Promise<{ url: string; label: string } | null> {
  const video = await getOffline(userId, videoId).catch(() => null);
  if (!video) return null;
  const file = video.whole ? await wholeFile(video.key) : await joinOldCopy(video);
  return file ? { url: URL.createObjectURL(file), label: video.qualityLabel } : null;
}

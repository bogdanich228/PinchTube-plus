/* Browser-cache download coordinator. IndexedDB persistence lives in offline-storage.ts. */
import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import { errorMessage, hasErrorName } from '../../shared/api/errors';
import { urls, type DownloadStatus } from '../../shared/api/types';
import type { TranslationKey } from '../../shared/i18n';
import { completeDetails, deleteAllOffline, deleteOffline, getOffline, joinPieces, keyOf, listOffline, offlineSource, piecesOf, run, storeWhole, type OfflineVideo } from './offline-storage';

export type { OfflineVideo } from './offline-storage';
export { completeDetails, getOffline, listOffline, offlineSource } from './offline-storage';
type DownloadFailureKey = 'download.serverConversionFailed' | 'download.serverRefused' | 'download.saveFailed' | 'download.notEnoughSpace' | 'download.failed';
export interface DownloadTask { videoId: string; title: string; mode: 'device' | 'file'; phase: 'waiting' | 'preparing' | 'downloading' | 'saving' | 'failed'; progress: number; error: DownloadFailureKey | null; errorDetail: string | null; errorStatus: number | null; }
export interface DownloadRequest { userId: number; videoId: string; title: string; channelTitle: string; channelId: string; aired: number | null; quality: string; qualityLabel: string; mode: 'device' | 'file'; release?: boolean; }

const PIECE_BYTES = 8 * 1024 * 1024;
const POLL_MS = 2000;
const STORED_EVENT = 'ytm-offline-stored';
const PROGRESS_EVENT = 'ytm-offline-progress';
const SAVED_EVENT = 'ytm-offline-saved-ids';
const tasks = new Map<string, DownloadTask>();
const controllers = new Map<string, AbortController>();
let savedFor: number | null = null;
let savedIds: ReadonlySet<string> = new Set();

function changed(): void { window.dispatchEvent(new CustomEvent(STORED_EVENT)); }
function setTask(videoId: string, task: DownloadTask | null): void { if (task) tasks.set(videoId, task); else tasks.delete(videoId); window.dispatchEvent(new CustomEvent(PROGRESS_EVENT)); }
export async function removeOffline(userId: number, videoId: string): Promise<void> { await deleteOffline(userId, videoId); changed(); }
export async function removeAllOffline(userId: number): Promise<void> {
  if (!(await listOffline(userId)).length) return;
  await deleteAllOffline(userId);
  changed();
}
export async function removeWatchedDownloads(userId: number, since: number, keepVideoId: string | null): Promise<void> {
  const videos = await listOffline(userId); if (!videos.length) return;
  const { items } = await api.post<{ items: Record<string, number> }>('/api/videos/watched-times', { ids: videos.map((video) => video.videoId) });
  for (const video of videos) { const watchedAt = items[video.videoId]; if (watchedAt && watchedAt > Math.max(video.savedAt, since) && video.videoId !== keepVideoId) await removeOffline(userId, video.videoId); }
}
export const OFFLINE_SORTS = ['date_desc', 'date_asc', 'saved_desc', 'title_asc', 'title_desc'] as const;
export function offlineSortOptions(t: Translate): { value: string; label: string }[] { return [
  { value: 'date_desc', label: t('download.sort.newest') }, { value: 'date_asc', label: t('download.sort.oldest') },
  { value: 'saved_desc', label: t('download.sort.recentlySaved') }, { value: 'title_asc', label: t('download.sort.titleAsc') },
  { value: 'title_desc', label: t('download.sort.titleDesc') },
]; }
export function sortOffline(videos: OfflineVideo[], sort: string): OfflineVideo[] {
  const byTitle = (a: OfflineVideo, b: OfflineVideo) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
  const byDate = (direction: 1 | -1) => (a: OfflineVideo, b: OfflineVideo) => a.aired == null || b.aired == null ? (a.aired == null ? 1 : 0) - (b.aired == null ? 1 : 0) : (a.aired - b.aired) * direction;
  const compare = sort === 'date_desc' ? byDate(-1) : sort === 'date_asc' ? byDate(1) : sort === 'title_asc' ? byTitle : sort === 'title_desc' ? (a: OfflineVideo, b: OfflineVideo) => byTitle(b, a) : (a: OfflineVideo, b: OfflineVideo) => b.savedAt - a.savedAt;
  return [...videos].sort(compare);
}
function useEventCount(event: string): number { const [count, setCount] = useState(0); useEffect(() => { const bump = () => setCount((n) => n + 1); window.addEventListener(event, bump); return () => window.removeEventListener(event, bump); }, [event]); return count; }
export function useOfflineVersion(): number { return useEventCount(STORED_EVENT); }
export function useDownloadTask(videoId: string): DownloadTask | null { useEventCount(PROGRESS_EVENT); return tasks.get(videoId) ?? null; }
export function useDownloadTasks(): DownloadTask[] { useEventCount(PROGRESS_EVENT); return Array.from(tasks.values()); }
type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;
export function taskLabel(task: DownloadTask, t: Translate): string { const progress = Math.round(task.progress * 100); if (task.phase === 'waiting') return t('download.waiting'); if (task.phase === 'preparing') return t('download.preparing', { progress }); if (task.phase === 'saving') return t('download.saving'); return t('download.downloading', { progress }); }
export function taskErrorLabel(task: DownloadTask, t: Translate): string { return task.error === 'download.serverRefused' ? t(task.error, { status: task.errorStatus ?? '' }) : t(task.error ?? 'download.failed'); }
async function loadSavedIds(userId: number): Promise<void> { const videos = await listOffline(userId).catch(() => []); if (savedFor !== userId) return; savedIds = new Set(videos.map((video) => video.videoId)); window.dispatchEvent(new CustomEvent(SAVED_EVENT)); }
window.addEventListener(STORED_EVENT, () => { if (savedFor !== null) void loadSavedIds(savedFor); });
export function useIsSaved(userId: number | null, videoId: string): boolean { useEventCount(SAVED_EVENT); useEffect(() => { if (userId === null || savedFor === userId) return; savedFor = userId; savedIds = new Set(); void loadSavedIds(userId); }, [userId]); return userId !== null && savedFor === userId && savedIds.has(videoId); }

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
class DownloadFailure extends Error { constructor(readonly key: DownloadFailureKey, readonly detail: string | null = null, readonly status: number | null = null) { super(detail ?? key); } }
async function prepare(request: DownloadRequest, signal: AbortSignal): Promise<void> { const path = `/api/videos/${request.videoId}/downloads/${request.quality}`; let status = await api.post<DownloadStatus>(path); while (status.state !== 'ready') { if (status.state === 'failed') throw new DownloadFailure('download.serverConversionFailed', status.error); setTask(request.videoId, { videoId: request.videoId, title: request.title, mode: request.mode, phase: 'preparing', progress: status.progress, error: null, errorDetail: null, errorStatus: null }); await sleep(POLL_MS); if (signal.aborted) throw new DOMException('Cancelled', 'AbortError'); status = await api.get<DownloadStatus>(path); } }
/** The sole direct fetch: stream response chunks into IndexedDB rather than memory. */
async function store(request: DownloadRequest, url: string, signal: AbortSignal): Promise<void> {
  const key = keyOf(request.userId, request.videoId); void navigator.storage?.persist?.().catch(() => {});
  const response = await fetch(url, { credentials: 'same-origin', signal }); if (!response.ok || !response.body) throw new DownloadFailure('download.serverRefused', `HTTP ${response.status}`, response.status);
  const total = Number(response.headers.get('Content-Length')) || 0, mime = response.headers.get('Content-Type') || 'video/mp4';
  await run(['pieces'], 'readwrite', (tx) => { tx.objectStore('pieces').delete(piecesOf(key)); });
  const reader = response.body.getReader(); let gathered: Uint8Array[] = [], gatheredBytes = 0, received = 0, index = 0;
  const flush = async () => { if (!gatheredBytes) return; const blob = new Blob(gathered as BlobPart[]); const piece = { key, index, blob }; index += 1; gathered = []; gatheredBytes = 0; await run(['pieces'], 'readwrite', (tx) => { tx.objectStore('pieces').put(piece); }); };
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; gathered.push(value); gatheredBytes += value.byteLength; received += value.byteLength; if (gatheredBytes >= PIECE_BYTES) await flush(); setTask(request.videoId, { videoId: request.videoId, title: request.title, mode: 'device', phase: 'downloading', progress: total ? received / total : 0, error: null, errorDetail: null, errorStatus: null }); } await flush(); setTask(request.videoId, { videoId: request.videoId, title: request.title, mode: 'device', phase: 'saving', progress: 1, error: null, errorDetail: null, errorStatus: null }); const joined = await joinPieces(key, index, mime); if (!joined) throw new DownloadFailure('download.saveFailed'); await storeWhole({ key, userId: request.userId, videoId: request.videoId, title: request.title, channelTitle: request.channelTitle, channelId: request.channelId, aired: request.aired, quality: request.quality, qualityLabel: request.qualityLabel, mime, size: received, pieces: index, savedAt: Date.now() }, joined); changed(); } catch (error) { await run(['pieces'], 'readwrite', (tx) => { tx.objectStore('pieces').delete(piecesOf(key)); }).catch(() => {}); throw error; }
}
function fileUrl(request: DownloadRequest, saveAs: boolean): string { return request.quality === 'original' ? urls.original(request.videoId) + (saveAs ? '?download=1' : '') : `/api/videos/${request.videoId}/downloads/${request.quality}/file${saveAs ? '?attachment=1' : ''}`; }
function saveAsFile(url: string): void { const link = document.createElement('a'); link.href = url; link.download = ''; link.rel = 'noopener'; document.body.appendChild(link); link.click(); link.remove(); }
const waiting: DownloadRequest[] = []; let busy = false;
function failTask(request: DownloadRequest, error: DownloadFailureKey, errorDetail: string | null = null, errorStatus: number | null = null): void { setTask(request.videoId, { videoId: request.videoId, title: request.title, mode: request.mode, phase: 'failed', progress: 0, error, errorDetail, errorStatus }); }
async function runDownload(request: DownloadRequest): Promise<void> { const controller = new AbortController(); controllers.set(request.videoId, controller); setTask(request.videoId, { videoId: request.videoId, title: request.title, mode: request.mode, phase: request.quality === 'original' ? 'downloading' : 'preparing', progress: 0, error: null, errorDetail: null, errorStatus: null }); try { if (request.quality !== 'original') await prepare(request, controller.signal); if (request.mode === 'file') saveAsFile(fileUrl(request, true)); else { await store(request, fileUrl(request, false), controller.signal); if (request.release && request.quality !== 'original') void api.del(`/api/videos/${request.videoId}/downloads/${request.quality}`).catch(() => {}); } setTask(request.videoId, null); } catch (error: unknown) { if (hasErrorName(error, 'AbortError')) setTask(request.videoId, null); else if (hasErrorName(error, 'QuotaExceededError')) { for (const next of [request, ...waiting.splice(0)]) failTask(next, 'download.notEnoughSpace', errorMessage(error, '')); } else if (error instanceof DownloadFailure) failTask(request, error.key, error.detail, error.status); else failTask(request, 'download.failed', errorMessage(error, '')); } finally { controllers.delete(request.videoId); } }
function pump(): void { if (busy) return; const next = waiting.shift(); if (!next) return; busy = true; void runDownload(next).finally(() => { busy = false; pump(); }); }
export function startDownload(request: DownloadRequest, { atBack = false } = {}): void { const existing = tasks.get(request.videoId); if (existing && existing.phase !== 'failed') return; setTask(request.videoId, { videoId: request.videoId, title: request.title, mode: request.mode, phase: 'waiting', progress: 0, error: null, errorDetail: null, errorStatus: null }); if (atBack) waiting.push(request); else waiting.unshift(request); pump(); }
export function cancelDownload(videoId: string): void { const place = waiting.findIndex((request) => request.videoId === videoId); if (place >= 0) waiting.splice(place, 1); const controller = controllers.get(videoId); if (controller) controller.abort(); else setTask(videoId, null); }
export function cancelAllDownloads(): void { for (const videoId of Array.from(tasks.keys())) cancelDownload(videoId); }

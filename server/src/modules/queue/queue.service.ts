import { mapVideo } from '../video/video.mapper.js';
import { videoScope } from '../video/video.service.js';
import type { VideoDto, Viewer } from '../video/video.types.js';
import * as repository from './queue.repository.js';
export const QUEUE_MAX = 5000;
export function listQueue(viewer: Viewer): VideoDto[] { return repository.queueRows(videoScope(viewer), viewer.id).map((row) => mapVideo(row, viewer)); }
export function addToQueue(userId: number, videoId: string): boolean { return repository.add(userId, videoId, QUEUE_MAX); }
export const removeFromQueue = repository.remove;
export const clearQueue = repository.clear;
export const moveInQueue = repository.move;
export function mergeOrder(existing: string[], wanted: unknown): string[] { const known = new Set(existing); const seen = new Set<string>(); const out: string[] = []; if (Array.isArray(wanted)) for (const raw of wanted) { const id = String(raw); if (known.has(id) && !seen.has(id)) { out.push(id); seen.add(id); } } for (const id of existing) if (!seen.has(id)) out.push(id); return out; }
export function reorderQueue(userId: number, ids: string[]): void { repository.saveOrder(userId, mergeOrder(repository.queueIds(userId), ids)); }

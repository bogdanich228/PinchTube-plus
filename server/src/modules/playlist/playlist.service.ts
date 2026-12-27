import { CATALOG_VIDEO } from '../video/video.repository.js';
import { QUALITY_CHOICES } from '../../media/renditions.js';
import { mergeOrder } from '../queue/queue.service.js';
import { channelScope, mapVideo, ownerSees } from '../video/video.service.js';
import type { VideoDto, Viewer } from '../video/video.types.js';
import * as repository from './playlist.repository.js';

export const PLAYLIST_NAME_MAX = 100;
const PLAYLIST_ITEMS_MAX = 5000;

export interface PlaylistDto {
  id: number; name: string; shared: boolean; strict: boolean; quality: string; owner: string;
  mine: boolean; count: number; duration: number; coverVideoId: string | null; updatedAt: number;
}

function itemScope(viewer: Viewer): string {
  return `${CATALOG_VIDEO} AND (${channelScope(viewer, 'v.channel_id')} OR (pl.strict = 0 AND pl.user_id <> @viewerId AND ${ownerSees('pl', 'u', 'v')}))`;
}

function mapPlaylist(row: repository.PlaylistRow, viewer: Viewer): PlaylistDto {
  return { id: row.id, name: row.name, shared: row.shared === 1, strict: row.strict !== 0, quality: row.quality, owner: row.owner, mine: row.user_id === viewer.id, count: Number(row.count) || 0, duration: Number(row.duration) || 0, coverVideoId: row.cover, updatedAt: row.updated_at };
}

export function listPlaylists(viewer: Viewer): PlaylistDto[] { return repository.listRows(itemScope(viewer), viewer.id).map((row) => mapPlaylist(row, viewer)); }
export function getPlaylist(viewer: Viewer, id: number): PlaylistDto | undefined { const row = repository.findRow(itemScope(viewer), viewer.id, id); return row ? mapPlaylist(row, viewer) : undefined; }
export function playlistVideos(viewer: Viewer, id: number): VideoDto[] { return repository.videoRows(itemScope(viewer), viewer.id, id).map((row) => mapVideo(row, viewer)); }

export function cleanName(raw: unknown): string | null { if (typeof raw !== 'string') return null; const name = raw.replace(/\s+/g, ' ').trim().slice(0, PLAYLIST_NAME_MAX); return name || null; }
export function validQuality(raw: unknown): string | null { if (raw === 'auto') return 'auto'; return typeof raw === 'string' && QUALITY_CHOICES.includes(raw) ? raw : null; }
export function setPlaylistQuality(userId: number, id: number, quality: string): void { if (quality === 'auto') repository.clearQuality(userId, id); else repository.saveQuality(userId, id, quality); }
export function createPlaylist(userId: number, name: string, shared: boolean, quality: string): number { const id = repository.create(userId, name, shared, Date.now()); setPlaylistQuality(userId, id, quality); return id; }
export function updatePlaylist(userId: number, id: number, patch: { name?: string; shared?: boolean; strict?: boolean }): boolean { if (!repository.owned(userId, id)) return false; if (patch.name !== undefined) repository.updateName(id, patch.name); if (patch.shared !== undefined) repository.updateShared(id, patch.shared); if (patch.strict !== undefined) repository.updateStrict(id, patch.strict); repository.touch(id); return true; }
export const deletePlaylist = repository.removePlaylist;
export function addToPlaylist(userId: number, id: number, videoId: string): 'ok' | 'forbidden' | 'full' { if (!repository.owned(userId, id)) return 'forbidden'; const stats = repository.itemStats(id); if (stats.n >= PLAYLIST_ITEMS_MAX) return 'full'; if (repository.addItem(id, videoId, stats.last + 1, Date.now())) repository.touch(id); return 'ok'; }
export function removeFromPlaylist(userId: number, id: number, videoId: string): boolean { if (!repository.owned(userId, id)) return false; repository.removeItem(id, videoId); repository.touch(id); return true; }
export function reorderPlaylist(userId: number, id: number, ids: unknown): boolean { if (!repository.owned(userId, id)) return false; repository.saveOrder(id, mergeOrder(repository.itemIds(id), ids)); repository.touch(id); return true; }
export const playlistsContaining = repository.containing;

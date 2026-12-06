import { db } from '../../db/index.js';
import type { VideoRow } from '../video/video.types.js';

export interface PlaylistRow {
  id: number; user_id: number; name: string; shared: number; strict: number; quality: string;
  updated_at: number; owner: string; count: number; duration: number | null; cover: string | null;
}

function playlistSelect(itemScope: string): string {
  return `
    SELECT pl.id, pl.user_id, pl.name, pl.shared, pl.strict, pl.updated_at,
           COALESCE((SELECT pp.quality FROM playlist_prefs pp
                      WHERE pp.playlist_id = pl.id AND pp.user_id = @viewerId), 'auto') AS quality,
           u.username AS owner,
           (SELECT COUNT(*) FROM playlist_items i JOIN videos v ON v.id = i.video_id
             WHERE i.playlist_id = pl.id AND ${itemScope}) AS count,
           (SELECT SUM(v.duration) FROM playlist_items i JOIN videos v ON v.id = i.video_id
             WHERE i.playlist_id = pl.id AND ${itemScope}) AS duration,
           (SELECT v.id FROM playlist_items i JOIN videos v ON v.id = i.video_id
             WHERE i.playlist_id = pl.id AND ${itemScope}
             ORDER BY i.position ASC LIMIT 1) AS cover
      FROM playlists pl
      JOIN users u ON u.id = pl.user_id`;
}

export function listRows(itemScope: string, viewerId: number): PlaylistRow[] {
  return db.prepare(`${playlistSelect(itemScope)} WHERE pl.user_id = @viewerId OR pl.shared = 1 ORDER BY (pl.user_id = @viewerId) DESC, pl.updated_at DESC`).all({ viewerId }) as PlaylistRow[];
}

export function findRow(itemScope: string, viewerId: number, id: number): PlaylistRow | undefined {
  return db.prepare(`${playlistSelect(itemScope)} WHERE pl.id = @id AND (pl.user_id = @viewerId OR pl.shared = 1)`).get({ id, viewerId }) as PlaylistRow | undefined;
}

export function videoRows(itemScope: string, viewerId: number, id: number): VideoRow[] {
  return db.prepare(`SELECT v.*, c.title AS channel_title, p.position AS p_position, p.watched AS p_watched FROM playlist_items i JOIN playlists pl ON pl.id = i.playlist_id JOIN users u ON u.id = pl.user_id JOIN videos v ON v.id = i.video_id JOIN channels c ON c.id = v.channel_id LEFT JOIN progress p ON p.video_id = v.id AND p.user_id = @viewerId WHERE i.playlist_id = @id AND ${itemScope} ORDER BY i.position ASC`).all({ id, viewerId }) as VideoRow[];
}

export function owned(userId: number, id: number): boolean { return Boolean(db.prepare('SELECT 1 FROM playlists WHERE id = ? AND user_id = ?').get(id, userId)); }
export function touch(id: number): void { db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(Date.now(), id); }
export function create(userId: number, name: string, shared: boolean, now: number): number { return Number(db.prepare('INSERT INTO playlists (user_id, name, shared, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(userId, name, shared ? 1 : 0, now, now).lastInsertRowid); }
export function updateName(id: number, name: string): void { db.prepare('UPDATE playlists SET name = ? WHERE id = ?').run(name, id); }
export function updateShared(id: number, shared: boolean): void { db.prepare('UPDATE playlists SET shared = ? WHERE id = ?').run(shared ? 1 : 0, id); }
export function updateStrict(id: number, strict: boolean): void { db.prepare('UPDATE playlists SET strict = ? WHERE id = ?').run(strict ? 1 : 0, id); }
export function clearQuality(userId: number, id: number): void { db.prepare('DELETE FROM playlist_prefs WHERE user_id = ? AND playlist_id = ?').run(userId, id); }
export function saveQuality(userId: number, id: number, quality: string): void { db.prepare('INSERT INTO playlist_prefs (user_id, playlist_id, quality) VALUES (?, ?, ?) ON CONFLICT(user_id, playlist_id) DO UPDATE SET quality = excluded.quality').run(userId, id, quality); }
export function removePlaylist(userId: number, id: number): boolean { return db.prepare('DELETE FROM playlists WHERE id = ? AND user_id = ?').run(id, userId).changes > 0; }
export function itemStats(id: number): { n: number; last: number } { return db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS last FROM playlist_items WHERE playlist_id = ?').get(id) as { n: number; last: number }; }
export function addItem(id: number, videoId: string, position: number, addedAt: number): boolean { return Boolean(db.prepare('INSERT INTO playlist_items (playlist_id, video_id, position, added_at) VALUES (?, ?, ?, ?) ON CONFLICT(playlist_id, video_id) DO NOTHING').run(id, videoId, position, addedAt).changes); }
export function removeItem(id: number, videoId: string): void { db.prepare('DELETE FROM playlist_items WHERE playlist_id = ? AND video_id = ?').run(id, videoId); }
export function itemIds(id: number): string[] { return (db.prepare('SELECT video_id FROM playlist_items WHERE playlist_id = ? ORDER BY position ASC').all(id) as { video_id: string }[]).map((row) => row.video_id); }
export function saveOrder(id: number, order: string[]): void { const update = db.prepare('UPDATE playlist_items SET position = ? WHERE playlist_id = ? AND video_id = ?'); db.transaction(() => order.forEach((videoId, index) => update.run(index + 1, id, videoId)))(); }
export function containing(userId: number, videoId: string): number[] { return (db.prepare('SELECT pl.id FROM playlists pl JOIN playlist_items i ON i.playlist_id = pl.id WHERE pl.user_id = ? AND i.video_id = ?').all(userId, videoId) as { id: number }[]).map((row) => row.id); }

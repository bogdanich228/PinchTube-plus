import { db } from '../../db/index.js';
import type { VideoRow } from '../video/video.types.js';

const SELECT_BASE = `SELECT v.*, c.title AS channel_title, p.position AS p_position, p.watched AS p_watched FROM videos v JOIN channels c ON c.id = v.channel_id LEFT JOIN progress p ON p.video_id = v.id AND p.user_id = @viewerId`;
export function queueRows(scope: string, viewerId: number): VideoRow[] { return db.prepare(`${SELECT_BASE} JOIN queue q ON q.video_id = v.id AND q.user_id = @viewerId WHERE ${scope} ORDER BY q.position ASC`).all({ viewerId }) as VideoRow[]; }
export function add(userId: number, videoId: string, max: number): boolean { const next = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS n, COUNT(*) AS count FROM queue WHERE user_id = ?').get(userId) as { n: number; count: number }; if (next.count >= max) return false; db.prepare('INSERT INTO queue (user_id, video_id, position, added_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, video_id) DO NOTHING').run(userId, videoId, next.n, Date.now()); return true; }
export function remove(userId: number, videoId: string): void { db.prepare('DELETE FROM queue WHERE user_id = ? AND video_id = ?').run(userId, videoId); }
export function clear(userId: number): void { db.prepare('DELETE FROM queue WHERE user_id = ?').run(userId); }
export function move(userId: number, videoId: string, direction: -1 | 1): void {
  const current = db.prepare('SELECT position FROM queue WHERE user_id = ? AND video_id = ?').get(userId, videoId) as { position: number } | undefined;
  if (!current) return;
  const neighbour = db.prepare(direction < 0 ? 'SELECT video_id, position FROM queue WHERE user_id = ? AND position < ? ORDER BY position DESC LIMIT 1' : 'SELECT video_id, position FROM queue WHERE user_id = ? AND position > ? ORDER BY position ASC LIMIT 1').get(userId, current.position) as { video_id: string; position: number } | undefined;
  if (!neighbour) return;
  db.transaction(() => { const update = db.prepare('UPDATE queue SET position = ? WHERE user_id = ? AND video_id = ?'); update.run(neighbour.position, userId, videoId); update.run(current.position, userId, neighbour.video_id); })();
}
export function queueIds(userId: number): string[] { return (db.prepare('SELECT video_id FROM queue WHERE user_id = ? ORDER BY position ASC').all(userId) as { video_id: string }[]).map((row) => row.video_id); }
export function saveOrder(userId: number, order: string[]): void { const update = db.prepare('UPDATE queue SET position = ? WHERE user_id = ? AND video_id = ?'); db.transaction(() => order.forEach((id, index) => update.run(index + 1, userId, id)))(); }

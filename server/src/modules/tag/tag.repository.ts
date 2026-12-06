import { db } from '../../db/index.js';

export interface TagRow { id: string; name: string; videoCount: number; }
/** See people.repository: unrelated global metadata remains visible. */
export function list(videoScope: string, viewerId: number): TagRow[] {
  return db.prepare(`
    SELECT t.id, t.name, COUNT(CASE WHEN ${videoScope} THEN 1 END) AS videoCount
    FROM tags t
    LEFT JOIN video_tags vt ON vt.tag_id = t.id
    LEFT JOIN videos v ON v.id = vt.video_id
    WHERE NOT EXISTS (SELECT 1 FROM video_tags hidden WHERE hidden.tag_id = t.id)
      OR EXISTS (
        SELECT 1 FROM video_tags visible
        JOIN videos v ON v.id = visible.video_id
        WHERE visible.tag_id = t.id AND ${videoScope}
      )
    GROUP BY t.id
    ORDER BY t.name COLLATE NOCASE
  `).all({ viewerId }) as TagRow[];
}
export function create(id: string, name: string, createdAt: number): void { db.prepare('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)').run(id, name, createdAt); }
export function remove(id: string): boolean { return Boolean(db.prepare('DELETE FROM tags WHERE id = ?').run(id).changes); }

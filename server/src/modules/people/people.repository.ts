import { db } from '../../db/index.js';

export type PersonKind = 'actor' | 'producer';
type PersonRow = { id: string; name: string; imageVersion: number; videoCount: number; description?: string | null; bannerVersion?: number };

function table(kind: PersonKind): 'actors' | 'producers' { return kind === 'actor' ? 'actors' : 'producers'; }
function relation(kind: PersonKind): 'video_actors' | 'video_producers' { return kind === 'actor' ? 'video_actors' : 'video_producers'; }
function relationColumn(kind: PersonKind): 'actor_id' | 'producer_id' { return kind === 'actor' ? 'actor_id' : 'producer_id'; }

/**
 * Lists people visible through the caller's video scope.  Entries without a
 * relation remain available: they are global metadata that an administrator
 * may attach to a video later, not metadata inferred from a hidden channel.
 */
export function list(kind: PersonKind, videoScope: string, viewerId: number): PersonRow[] {
  const entity = table(kind); const join = relation(kind); const foreignKey = relationColumn(kind);
  return db.prepare(`
    SELECT p.id, p.name, p.image_version AS imageVersion,
      ${kind === 'actor' ? 'p.description, p.banner_version AS bannerVersion,' : ''}
      COUNT(CASE WHEN v.id IS NOT NULL AND ${videoScope} THEN 1 END) AS videoCount
    FROM ${entity} p
    LEFT JOIN ${join} vp ON vp.${foreignKey} = p.id
    LEFT JOIN videos v ON v.id = vp.video_id
    WHERE NOT EXISTS (SELECT 1 FROM ${join} hidden WHERE hidden.${foreignKey} = p.id)
      OR EXISTS (
        SELECT 1 FROM ${join} visible
        JOIN videos v ON v.id = visible.video_id
        WHERE visible.${foreignKey} = p.id AND ${videoScope}
      )
    GROUP BY p.id
    ORDER BY p.name COLLATE NOCASE
  `).all({ viewerId }) as PersonRow[];
}
export function create(kind: PersonKind, id: string, name: string, createdAt: number, description?: string | null): void {
  if (kind === 'actor') {
    db.prepare('INSERT INTO actors (id, name, created_at, description) VALUES (?, ?, ?, ?)').run(id, name, createdAt, description ?? null);
    return;
  }
  db.prepare(`INSERT INTO ${table(kind)} (id, name, created_at) VALUES (?, ?, ?)`).run(id, name, createdAt);
}
export function rename(kind: PersonKind, id: string, name: string, description?: string | null): boolean {
  if (kind === 'actor' && description !== undefined) {
    return Boolean(db.prepare('UPDATE actors SET name = ?, description = ? WHERE id = ?').run(name, description, id).changes);
  }
  return Boolean(db.prepare(`UPDATE ${table(kind)} SET name = ? WHERE id = ?`).run(name, id).changes);
}
export function setActorBannerVersion(id: string, version: number): boolean {
  return Boolean(db.prepare('UPDATE actors SET banner_version = ? WHERE id = ?').run(version, id).changes);
}
export function exists(kind: PersonKind, id: string): boolean { return Boolean(db.prepare(`SELECT 1 FROM ${table(kind)} WHERE id = ?`).get(id)); }
export function touchImage(kind: PersonKind, id: string): void { db.prepare(`UPDATE ${table(kind)} SET image_version = image_version + 1 WHERE id = ?`).run(id); }
export function remove(kind: PersonKind, id: string): boolean { return Boolean(db.prepare(`DELETE FROM ${table(kind)} WHERE id = ?`).run(id).changes); }

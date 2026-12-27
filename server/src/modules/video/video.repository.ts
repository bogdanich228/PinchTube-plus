import { db } from '../../db/index.js';
import { getSettings } from '../settings/settings.service.js';
import type { ActorDto, ProducerDto, TagDto, VideoRow } from './video.types.js';

// Exclude quarantined rows and images indexed before the next scanner pass.
export const CATALOG_VIDEO = `(COALESCE(v.container, '') NOT IN ('unsupported', 'image2', 'image2pipe')
  AND COALESCE(v.container, '') NOT GLOB '*_pipe')`;

const CATALOG_SOURCE = `
  FROM videos v JOIN channels c ON c.id = v.channel_id
  LEFT JOIN progress p ON p.video_id = v.id AND p.user_id = @viewerId
`;
const SELECT_BASE = `
  SELECT v.*, c.title AS channel_title, p.position AS p_position, p.watched AS p_watched
  ${CATALOG_SOURCE}
`;

export const UNWATCHED = 'COALESCE(p.watched, 0) = 0';

// A stable shuffle per visit. The id breaks hash ties and keeps the cursor
// valid even if the last video was watched or removed between requests.
db.function('home_rank', { deterministic: true }, (seed, id) => {
  const key = String(id);
  let hash = Number(seed);
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0).toString(16).padStart(8, '0') + key;
});

export function homeRows(scope: string, format: string, params: Record<string, unknown>, limit: number) {
  return queryVideoRows(
    `WHERE ${scope} AND ${UNWATCHED} AND ${format}
      AND v.channel_id NOT IN (SELECT value FROM json_each(@hidden))
      AND (@after = '' OR home_rank(@seed, v.id) > home_rank(@seed, @after))`,
    params, 'home_rank(@seed, v.id)', limit, 0,
  );
}

export function cycleRows(scope: string, format: string, params: Record<string, unknown>, limit: number) {
  return queryVideoRows(
    `WHERE ${scope} AND ${format}
      AND (@hideWatched = 0 OR ${UNWATCHED})
      AND v.channel_id NOT IN (SELECT value FROM json_each(@hidden))
      AND v.id NOT IN (SELECT value FROM json_each(@seen))`,
    params, 'COALESCE(p.watched, 0), RANDOM()', limit, 0,
  );
}

export function channelIndexRows(values: { viewerId: number; channelId: string }, scope: string, hideWatched: boolean) {
  return db.prepare(`
    SELECT v.path, v.size,
      (${scope} AND ${hideWatched ? UNWATCHED : '1 = 1'}) AS visible
    ${CATALOG_SOURCE}
    WHERE v.channel_id = @channelId ORDER BY v.path
  `).all(values) as { path: string; size: number; visible: number }[];
}

export function hasChannelAccess(userId: number, channelId: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM user_channels WHERE user_id = ? AND channel_id = ?').get(userId, channelId));
}
export function hasVideoAccess(videoId: string, viewerId: number, scope: string): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM videos v WHERE v.id = @id AND ${scope}`).get({ id: videoId, viewerId }));
}
export function hasChannelArtworkAccess(channelId: string, viewerId: number, grantedVideos: string): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM videos v WHERE v.channel_id = @channelId AND v.id IN (${grantedVideos}) LIMIT 1`).get({ channelId, viewerId }));
}
export function findVideo(id: string, viewerId: number, scope: string): VideoRow | undefined {
  return db.prepare(`${SELECT_BASE} WHERE v.id = @id AND ${scope}`).get({ id, viewerId }) as VideoRow | undefined;
}
export function queryVideoRows(whereSql: string, params: Record<string, unknown>, order: string, limit: number, offset: number): VideoRow[] {
  return db.prepare(`${SELECT_BASE} ${whereSql} ORDER BY ${order} LIMIT @limit OFFSET @offset`).all({ ...params, limit, offset }) as VideoRow[];
}
export function countVideoRows(whereSql: string, params: Record<string, unknown>): number {
  return (db.prepare(`SELECT COUNT(*) AS n ${CATALOG_SOURCE} ${whereSql}`).get(params) as { n: number }).n;
}
export function continueWatchingRows(scope: string, values: Record<string, unknown>): VideoRow[] {
  return db.prepare(`${SELECT_BASE} WHERE ${scope} AND p.position > @minPosition AND COALESCE(p.watched, 0) = 0 AND (v.duration IS NULL OR p.position < v.duration * @threshold) ORDER BY p.updated_at DESC LIMIT @limit`).all(values) as VideoRow[];
}
export function recentlyAddedRows(scope: string, hideWatched: boolean, values: Record<string, unknown>): VideoRow[] {
  return db.prepare(`${SELECT_BASE} WHERE ${scope} ${hideWatched ? 'AND COALESCE(p.watched, 0) = 0' : ''} ORDER BY v.added_at DESC, v.aired DESC LIMIT @limit`).all(values) as VideoRow[];
}
export function rediscoverRows(scope: string, values: Record<string, unknown>): VideoRow[] {
  return db.prepare(`${SELECT_BASE} WHERE ${scope} AND COALESCE(p.watched, 0) = 0 AND COALESCE(p.position, 0) = 0 ORDER BY RANDOM() LIMIT @limit`).all(values) as VideoRow[];
}
export function actorsForVideo(videoId: string): ActorDto[] { return db.prepare('SELECT a.id, a.name, a.image_version AS imageVersion FROM video_actors va JOIN actors a ON a.id = va.actor_id WHERE va.video_id = ? ORDER BY va.position, a.name COLLATE NOCASE').all(videoId) as ActorDto[]; }
export function producersForVideo(videoId: string): ProducerDto[] { return db.prepare('SELECT p.id, p.name, p.image_version AS imageVersion FROM video_producers vp JOIN producers p ON p.id = vp.producer_id WHERE vp.video_id = ? ORDER BY vp.position, p.name COLLATE NOCASE').all(videoId) as ProducerDto[]; }
export function tagsForVideo(videoId: string): TagDto[] { return db.prepare('SELECT t.id, t.name FROM video_tags vt JOIN tags t ON t.id = vt.tag_id WHERE vt.video_id = ? ORDER BY vt.position, t.name COLLATE NOCASE').all(videoId) as TagDto[]; }
export function saveProgressRow(values: Record<string, unknown>): void { db.prepare(`INSERT INTO progress (user_id, video_id, position, duration, watched, updated_at, watched_at) VALUES (@userId, @videoId, @position, @duration, @watched, @now, @watchedAt) ON CONFLICT(user_id, video_id) DO UPDATE SET position = excluded.position, duration = excluded.duration, watched_at = CASE WHEN progress.watched = 0 AND excluded.watched = 1 THEN excluded.updated_at ELSE progress.watched_at END, watched = MAX(progress.watched, excluded.watched), updated_at = excluded.updated_at`).run(values); }
export function setWatchedRow(values: Record<string, unknown>): void { db.prepare(`INSERT INTO progress (user_id, video_id, position, duration, watched, updated_at, watched_at) VALUES (@userId, @videoId, @position, @duration, @watched, @now, @watchedAt) ON CONFLICT(user_id, video_id) DO UPDATE SET watched_at = CASE WHEN excluded.watched = 0 THEN NULL WHEN progress.watched = 0 THEN excluded.updated_at ELSE progress.watched_at END, watched = excluded.watched, position = excluded.position, updated_at = excluded.updated_at`).run(values); }
export function watchedProgressRows(userId: number): { video_id: string; watched_at: number }[] { return db.prepare('SELECT video_id, watched_at FROM progress WHERE user_id = ? AND watched = 1 AND watched_at IS NOT NULL').all(userId) as { video_id: string; watched_at: number }[]; }
export function knownActorIds(ids: string[]): string[] { return knownIds('actors', ids); }
export function knownProducerIds(ids: string[]): string[] { return knownIds('producers', ids); }
export function knownTagIds(ids: string[]): string[] { return knownIds('tags', ids); }
export interface RelationNfoValues { actorNames: string[]; producerNames: string[]; tagNames: string[]; }
export function relationNfoValues(actorIds: string[], producerIds: string[], tagIds: string[]): RelationNfoValues {
  return {
    actorNames: namesForIds('actors', actorIds),
    producerNames: namesForIds('producers', producerIds),
    tagNames: namesForIds('tags', tagIds),
  };
}
function knownIds(table: 'actors' | 'producers' | 'tags', ids: string[]): string[] {
  return (db.prepare(`SELECT id FROM ${table} WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as { id: string }[]).map((row) => row.id);
}
function namesForIds(table: 'actors' | 'producers' | 'tags', ids: string[]): string[] {
  if (ids.length === 0) return [];
  const rows = db.prepare(`SELECT id, name FROM ${table} WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as { id: string; name: string }[];
  const names = new Map(rows.map((row) => [row.id, row.name]));
  return ids.map((id) => names.get(id)).filter((name): name is string => name !== undefined);
}
export function replaceVideoRelations(videoId: string, actorIds: string[], producerIds: string[], tagIds: string[]): void {
  db.transaction(() => {
    db.prepare('DELETE FROM video_actors WHERE video_id = ?').run(videoId);
    const insert = db.prepare('INSERT INTO video_actors (video_id, actor_id, position) VALUES (?, ?, ?)');
    actorIds.forEach((actorId, position) => insert.run(videoId, actorId, position));
    db.prepare('DELETE FROM video_producers WHERE video_id = ?').run(videoId);
    const insertProducer = db.prepare('INSERT INTO video_producers (video_id, producer_id, position) VALUES (?, ?, ?)');
    producerIds.forEach((producerId, position) => insertProducer.run(videoId, producerId, position));
    db.prepare('DELETE FROM video_tags WHERE video_id = ?').run(videoId);
    const insertTag = db.prepare('INSERT INTO video_tags (video_id, tag_id, position) VALUES (?, ?, ?)');
    tagIds.forEach((tagId, position) => insertTag.run(videoId, tagId, position));
  })();
}
export function setShortMode(videoId: string, mode: 'auto' | 'short' | 'regular'): void { db.prepare('UPDATE videos SET short_mode = ? WHERE id = ?').run(mode, videoId); }
export function countAutoClassified(): number {
  const settings = getSettings().shorts;
  return (db.prepare("SELECT COUNT(*) AS count FROM videos WHERE short_mode = 'auto' AND ((@vertical = 1 AND width IS NOT NULL AND height IS NOT NULL AND height > width) OR (@duration = 1 AND duration IS NOT NULL AND duration > 0 AND duration <= @maxDuration))").get({ vertical: settings.autoClassifyVertical ? 1 : 0, duration: settings.autoClassifyDuration ? 1 : 0, maxDuration: settings.maxDurationSeconds }) as { count: number }).count;
}
export interface ThumbnailSourceRow { thumb: string | null; channel_id: string; path: string; duration: number | null; mtime: number | null; }
export function thumbnailSource(videoId: string): ThumbnailSourceRow | undefined {
  return db.prepare(`SELECT thumb, channel_id, path, duration, mtime FROM videos v WHERE id = ? AND ${CATALOG_VIDEO}`).get(videoId) as ThumbnailSourceRow | undefined;
}

export function posterCandidates(channelId: string | null): { id: string }[] {
  const sql = `SELECT id FROM videos v WHERE ${CATALOG_VIDEO} AND (thumb IS NULL OR thumb = '')`;
  if (channelId === null) return db.prepare(sql).all() as { id: string }[];
  return db.prepare(sql + ' AND channel_id = ?').all(channelId) as { id: string }[];
}

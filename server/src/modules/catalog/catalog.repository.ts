import { CATALOG_VIDEO } from '../video/video.repository.js';
import { db } from '../../db/index.js';
import type Database from 'better-sqlite3';

export interface CatalogChannelRow {
  id: string;
  title: string;
  plot: string | null;
  poster: string | null;
  banner: string | null;
  fanart: string | null;
  art_version: number;
  video_count: number;
  latest_aired: number | null;
  unwatched_count: number;
}

const CHANNEL_SELECT = `SELECT c.id, c.title, c.plot, c.poster, c.banner, c.fanart, COALESCE(e.art_version, 0) AS art_version, COUNT(v.id) AS video_count, MAX(v.aired) AS latest_aired, SUM(CASE WHEN v.id IS NOT NULL AND COALESCE(p.watched, 0) = 0 THEN 1 ELSE 0 END) AS unwatched_count FROM channels c LEFT JOIN channel_edits e ON e.channel_id = c.id LEFT JOIN videos v ON v.channel_id = c.id AND ${CATALOG_VIDEO} LEFT JOIN progress p ON p.video_id = v.id AND p.user_id = @viewerId`;

/** Allows catalog aggregation to be exercised against an isolated SQLite fixture. */
export function channelRowsFor(database: Database.Database, scope: string, viewerId: number, order: 'name' | 'recent'): CatalogChannelRow[] {
  const sql = `${CHANNEL_SELECT} WHERE ${scope} GROUP BY c.id ORDER BY ${order === 'recent' ? 'latest_aired DESC, c.title COLLATE NOCASE ASC' : 'c.title COLLATE NOCASE ASC'}`;
  return database.prepare(sql).all({ viewerId }) as CatalogChannelRow[];
}

export function channelRows(scope: string, viewerId: number, order: 'name' | 'recent'): CatalogChannelRow[] {
  return channelRowsFor(db, scope, viewerId, order);
}

export function channelRow(scope: string, viewerId: number, id: string): CatalogChannelRow | undefined {
  return db.prepare(`${CHANNEL_SELECT} WHERE c.id = @id AND ${scope} GROUP BY c.id`).get({ id, viewerId }) as CatalogChannelRow | undefined;
}
export function allChannelNames(): { id: string; title: string }[] { return db.prepare('SELECT id, title FROM channels ORDER BY title COLLATE NOCASE ASC').all() as { id: string; title: string }[]; }
export function artwork(id: string, kind: 'poster' | 'banner' | 'fanart'): string | null { const row = db.prepare(`SELECT ${kind} AS file FROM channels WHERE id = ?`).get(id) as { file: string | null } | undefined; return row?.file ?? null; }

import { db } from '../../../db/index.js';
import { writeVideoNfo, type VideoNfo } from '../../../library/nfo.js';
import type { ExistingVideo, VideoRow } from './scan.types.js';

const SCAN_LOGIC_VERSION = 8;

const upsertChannel = db.prepare(`
  INSERT INTO channels (id, folder, path, title, plot, poster, banner, fanart, nfo_mtime, last_seen)
  VALUES (@id, @folder, @path, @title, @plot, @poster, @banner, @fanart, @nfo_mtime, @last_seen)
  ON CONFLICT(id) DO UPDATE SET
    folder = excluded.folder, path = excluded.path, title = excluded.title, plot = excluded.plot,
    poster = excluded.poster, banner = excluded.banner, fanart = excluded.fanart,
    nfo_mtime = excluded.nfo_mtime, last_seen = excluded.last_seen
`);
const selectVideo = db.prepare('SELECT id, mtime, size, container, vcodec, chapters, short_mode FROM videos WHERE id = ?');
const insertVideo = db.prepare(`
  INSERT INTO videos (
    id, channel_id, path, dir, rel_path, season, title, plot, aired,
    duration, width, height, fps, vcodec, acodec, container, bitrate,
    size, mtime, thumb, subtitles, youtube_id, source_url, chapters, short_mode, added_at, last_seen
  ) VALUES (
    @id, @channel_id, @path, @dir, @rel_path, @season, @title, @plot, @aired,
    @duration, @width, @height, @fps, @vcodec, @acodec, @container, @bitrate,
    @size, @mtime, @thumb, @subtitles, @youtube_id, @source_url, @chapters, @short_mode, @added_at, @last_seen
  )
  ON CONFLICT(id) DO UPDATE SET
    channel_id = excluded.channel_id, path = excluded.path, dir = excluded.dir,
    rel_path = excluded.rel_path, season = excluded.season, title = excluded.title,
    plot = excluded.plot, aired = excluded.aired,
    duration = COALESCE(excluded.duration, videos.duration),
    width = COALESCE(excluded.width, videos.width), height = COALESCE(excluded.height, videos.height),
    fps = COALESCE(excluded.fps, videos.fps), vcodec = COALESCE(excluded.vcodec, videos.vcodec),
    acodec = COALESCE(excluded.acodec, videos.acodec), container = COALESCE(excluded.container, NULLIF(videos.container, 'unsupported')),
    bitrate = COALESCE(excluded.bitrate, videos.bitrate), size = excluded.size, mtime = excluded.mtime,
    thumb = excluded.thumb, subtitles = excluded.subtitles,
    youtube_id = COALESCE(excluded.youtube_id, videos.youtube_id), source_url = excluded.source_url,
    chapters = COALESCE(excluded.chapters, videos.chapters), short_mode = excluded.short_mode, last_seen = excluded.last_seen
`);
const touchVideo = db.prepare('UPDATE videos SET last_seen = ? WHERE path = ? AND channel_id = ?');
const touchSubtree = db.prepare(`
  UPDATE videos SET last_seen = ? WHERE channel_id = ? AND (dir = ? OR substr(dir, 1, length(?)) = ?)
`);

export function preserveScannedChannel(channelId: string, seenAt: number): void {
  db.prepare('UPDATE channels SET last_seen = ? WHERE id = ?').run(seenAt, channelId);
}

export function preserveScannedVideo(channelId: string, file: string, seenAt: number): void {
  touchVideo.run(seenAt, file, channelId);
}

// Keep the ID and user relationships so replacing a bad file restores them.
// Clear stale probe fields because the normal upsert preserves missing values.
export function excludeScannedVideo(channelId: string, file: string, seenAt: number): void {
  db.prepare(`UPDATE videos SET container = 'unsupported', last_seen = ?, duration = NULL,
    width = NULL, height = NULL, fps = NULL, vcodec = NULL, acodec = NULL, bitrate = NULL
    WHERE channel_id = ? AND path = ?`).run(seenAt, channelId, file);
}

export function preserveScannedSubtree(channelId: string, directory: string, prefix: string, seenAt: number): void {
  touchSubtree.run(seenAt, channelId, directory, prefix, prefix);
}
const upsertScanDir = db.prepare(`
  INSERT INTO scan_dirs (path, mtime, last_seen) VALUES (?, ?, ?)
  ON CONFLICT(path) DO UPDATE SET mtime = excluded.mtime, last_seen = excluded.last_seen
`);
const selectScanDir = db.prepare('SELECT mtime FROM scan_dirs WHERE path = ?');

export function needsFullRescan(): boolean {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('scan_logic_version') as
    | { value: string }
    | undefined;
  return !row || Number(row.value) !== SCAN_LOGIC_VERSION;
}

export function markScanLogicVersion(): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run('scan_logic_version', String(SCAN_LOGIC_VERSION));
}

export function saveChannel(values: Record<string, unknown>): void {
  upsertChannel.run(values);
}

export function findVideo(id: string): ExistingVideo | undefined {
  return selectVideo.get(id) as ExistingVideo | undefined;
}

export function isUnchangedDirectory(dir: string, mtime: number, full: boolean): boolean {
  const known = selectScanDir.get(dir) as { mtime: number } | undefined;
  return !full && known !== undefined && known.mtime === mtime;
}

export function saveScanDirectory(dir: string, mtime: number, seenAt: number): void {
  upsertScanDir.run(dir, mtime, seenAt);
}

export const saveScannedVideo = db.transaction((values: VideoRow, nfo: VideoNfo, infoPath: string): void => {
  insertVideo.run(values);
  restoreVideoRelationships(values.id, nfo);
  mirrorVideoRelationships(infoPath, values.id, nfo);
});

function restoreVideoRelationships(videoId: string, nfo: VideoNfo | null): void {
  if (!nfo) return;
  const relationships: [string[] | undefined, string[] | undefined, string, string, string][] = [
    [nfo.actorIds, nfo.actorNames, 'video_actors', 'actor_id', 'actors'],
    [nfo.producerIds, nfo.producerNames, 'video_producers', 'producer_id', 'producers'],
    [nfo.tagIds, nfo.tagNames, 'video_tags', 'tag_id', 'tags'],
  ];
  db.transaction(() => {
    for (const [ids, names, table, column, relatedTable] of relationships) {
      if (ids === undefined && names === undefined) continue;
      db.prepare(`DELETE FROM ${table} WHERE video_id = ?`).run(videoId);
      const insert = db.prepare(`INSERT OR IGNORE INTO ${table} (video_id, ${column}, position) VALUES (?, ?, ?)`);
      const byId = db.prepare(`SELECT id, name FROM ${relatedTable} WHERE id = ?`);
      const all = db.prepare(`SELECT id, name FROM ${relatedTable}`).all() as { id: string; name: string }[];
      const resolved = resolvePortableRelations(ids, names, (id) => byId.get(id) as { id: string; name: string } | undefined, all);
      resolved.forEach((id, position) => insert.run(videoId, id, position));
    }
  })();
}

/** Names make a relation portable; IDs remain an exact fast path for legacy NFO. */
function resolvePortableRelations(
  ids: string[] | undefined,
  names: string[] | undefined,
  findById: (id: string) => { id: string; name: string } | undefined,
  people: { id: string; name: string }[],
): string[] {
  const count = Math.max(ids?.length ?? 0, names?.length ?? 0);
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < count; index += 1) {
    const id = ids?.[index];
    const name = names?.[index];
    const normalizedName = name ? normalizePortableName(name) : null;
    const local = id ? findById(id) : undefined;
    // An ID paired with a name is accepted only when it identifies that same
    // entity. Foreign or stale IDs fall through to the portable name lookup.
    let match = local && (!normalizedName || normalizePortableName(local.name) === normalizedName) ? local : undefined;
    if (!match && normalizedName) {
      const candidates = people.filter((person) => normalizePortableName(person.name) === normalizedName);
      if (candidates.length === 1) match = candidates[0];
    }
    // ID-only records are the pre-portability format and retain their exact
    // same-installation restore behaviour. Ambiguous name matches are ignored.
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      result.push(match.id);
    }
  }
  return result;
}

function normalizePortableName(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function mirrorVideoRelationships(file: string, videoId: string, nfo: VideoNfo | null): void {
  if (!nfo) return;
  const complete = nfo.actorIds !== undefined && nfo.producerIds !== undefined && nfo.tagIds !== undefined &&
    nfo.actorNames !== undefined && nfo.producerNames !== undefined && nfo.tagNames !== undefined;
  if (complete) return;
  const relations = (table: string, column: string, people: string): { ids: string[]; names: string[] } => {
    const rows = db.prepare(`SELECT r.${column} AS id, p.name FROM ${table} r JOIN ${people} p ON p.id = r.${column} WHERE r.video_id = ? ORDER BY r.position`).all(videoId) as { id: string; name: string }[];
    return { ids: rows.map((row) => row.id), names: rows.map((row) => row.name) };
  };
  const actors = relations('video_actors', 'actor_id', 'actors');
  const producers = relations('video_producers', 'producer_id', 'producers');
  const tags = relations('video_tags', 'tag_id', 'tags');
  writeVideoNfo(file, {
    ...nfo,
    actorIds: nfo.actorIds ?? actors.ids,
    producerIds: nfo.producerIds ?? producers.ids,
    tagIds: nfo.tagIds ?? tags.ids,
    actorNames: nfo.actorNames ?? actors.names,
    producerNames: nfo.producerNames ?? producers.names,
    tagNames: nfo.tagNames ?? tags.names,
  });
}

export function removeStaleEntries(seenAt: number): number {
  const removed = db.prepare('DELETE FROM videos WHERE last_seen < ?').run(seenAt);
  db.prepare('DELETE FROM channels WHERE last_seen < ?').run(seenAt);
  db.prepare('DELETE FROM scan_dirs WHERE last_seen < ?').run(seenAt);
  return removed.changes;
}

export function knownVideoCount(): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM videos').get() as { n: number }).n;
}

export function channelForRefresh(channelId: string): { folder: string; path: string; last_seen: number; title: string } | undefined {
  return db.prepare('SELECT folder, path, last_seen, title FROM channels WHERE id = ?').get(channelId) as
    | { folder: string; path: string; last_seen: number; title: string }
    | undefined;
}

export function videoForMetadataRefresh(videoId: string): {
  path: string; title: string; plot: string | null; aired: number | null; youtube_id: string | null; source_url: string | null; duration: number | null;
} | undefined {
  return db.prepare('SELECT path, title, plot, aired, youtube_id, source_url, duration FROM videos WHERE id = ?').get(videoId) as
    | { path: string; title: string; plot: string | null; aired: number | null; youtube_id: string | null; source_url: string | null; duration: number | null }
    | undefined;
}

export function saveRefreshedVideoMetadata(values: [string, string | null, number | null, string | null, string | null, string, string]): void {
  db.prepare('UPDATE videos SET title = ?, plot = ?, aired = ?, youtube_id = ?, source_url = ?, chapters = ? WHERE id = ?').run(...values);
}

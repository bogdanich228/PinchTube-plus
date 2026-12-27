import { getSettings, settingsFor } from '../settings/settings.service.js';
import { mapVideo } from './video.mapper.js';
import { isShort } from './video.mapper.js';
import * as repository from './video.repository.js';
import type { ActorDto, ProducerDto, QueryOptions, SortKey, TagDto, VideoDto, VideoRow, Viewer } from './video.types.js';

export type { ActorDto, ProducerDto, QueryOptions, SortKey, TagDto, VideoDto, VideoRow, Viewer } from './video.types.js';
export { mapVideo } from './video.mapper.js';

export function channelScope(viewer: Viewer, column?: string): string {
  const access = viewer.isAdmin || viewer.allChannels ? '1 = 1'
    : `${column ?? 'v.channel_id'} IN (SELECT channel_id FROM user_channels WHERE user_id = @viewerId)`;
  return column ? access : `${repository.CATALOG_VIDEO} AND ${access}`;
}
export function ownerSees(pl: string, owner: string, v: string): string {
  return `(${owner}.is_admin = 1 OR ${owner}.all_channels = 1 OR ${v}.channel_id IN (SELECT channel_id FROM user_channels WHERE user_id = ${pl}.user_id))`;
}
export const GRANTED_VIDEOS = `SELECT gi.video_id FROM playlist_items gi JOIN playlists gp ON gp.id = gi.playlist_id JOIN users gu ON gu.id = gp.user_id JOIN videos gv ON gv.id = gi.video_id WHERE gp.strict = 0 AND gp.shared = 1 AND gp.user_id <> @viewerId AND ${ownerSees('gp', 'gu', 'gv')}`;
function authorizedVideo(viewer: Viewer): string {
  if (viewer.isAdmin || viewer.allChannels) return '1 = 1';
  return `(${channelScope(viewer, 'v.channel_id')} OR v.id IN (${GRANTED_VIDEOS}))`;
}
export function videoScope(viewer: Viewer): string {
  return `${repository.CATALOG_VIDEO} AND ${authorizedVideo(viewer)}`;
}
export function isExcludedVideo(viewer: Viewer, id: string): boolean {
  return repository.hasVideoAccess(id, viewer.id, `${authorizedVideo(viewer)} AND NOT ${repository.CATALOG_VIDEO}`);
}
export function canSeeChannel(viewer: Viewer, channelId: string): boolean { return viewer.isAdmin || viewer.allChannels || repository.hasChannelAccess(viewer.id, channelId); }
export function canSeeVideo(viewer: Viewer, videoId: string): boolean { return viewer.isAdmin || viewer.allChannels || repository.hasVideoAccess(videoId, viewer.id, videoScope(viewer)); }
export function canSeeChannelArt(viewer: Viewer, channelId: string): boolean { return canSeeChannel(viewer, channelId) || repository.hasChannelArtworkAccess(channelId, viewer.id, GRANTED_VIDEOS); }

function orderBy(sort: SortKey): string {
  switch (sort) {
    case 'date_asc': return 'v.aired ASC, v.title COLLATE NOCASE ASC';
    case 'title_asc': return 'v.title COLLATE NOCASE ASC';
    case 'title_desc': return 'v.title COLLATE NOCASE DESC';
    case 'added_desc': return 'v.added_at DESC, v.aired DESC';
    case 'added_asc': return 'v.added_at ASC, v.aired ASC';
    case 'date_desc': default: return 'v.aired DESC, v.title COLLATE NOCASE ASC';
  }
}
/** Membership in the channel's default /api/videos feed, with no user search filters. */
export function channelIndex(viewer: Viewer, channelId: string) {
  return repository.channelIndexRows({ viewerId: viewer.id, channelId }, channelScope(viewer), settingsFor(viewer.id).ui.hideWatched);
}

function formatFilter(short: boolean, params: Record<string, unknown>): string {
  const shorts = getSettings().shorts;
  params.autoVertical = shorts.autoClassifyVertical ? 1 : 0;
  params.autoDuration = shorts.autoClassifyDuration ? 1 : 0;
  params.maxShortDuration = shorts.maxDurationSeconds;
  return short
    ? "(v.short_mode = 'short' OR (v.short_mode = 'auto' AND ((@autoVertical = 1 AND v.width IS NOT NULL AND v.height IS NOT NULL AND v.height > v.width) OR (@autoDuration = 1 AND v.duration IS NOT NULL AND v.duration > 0 AND v.duration <= @maxShortDuration))))"
    : "(v.short_mode = 'regular' OR (v.short_mode = 'auto' AND NOT ((@autoVertical = 1 AND v.width IS NOT NULL AND v.height IS NOT NULL AND v.height > v.width) OR (@autoDuration = 1 AND v.duration IS NOT NULL AND v.duration > 0 AND v.duration <= @maxShortDuration))))";
}

export function homeFeed(viewer: Viewer, seed: number, regular?: string, shorts?: string) {
  const settings = settingsFor(viewer.id);
  const hidden = JSON.stringify(settings.home.channelRows.filter(row => !row.enabled).map(row => row.id));
  const scope = channelScope(viewer);

  function page(short: boolean, after: string | undefined, limit: number) {
    if (after === undefined || (short && !settings.appearance.visibleSections.shorts)) {
      return { items: [], next: null };
    }
    const params = { viewerId: viewer.id, hidden, seed, after };
    const rows = repository.homeRows(scope, formatFilter(short, params), params, limit + 1);
    const items = rows.slice(0, limit).map(row => mapVideo(row, viewer));
    return { items, next: rows.length > limit ? rows[limit - 1].id : null };
  }

  return { regular: page(false, regular, 12), shorts: page(true, shorts, 15) };
}

export function cycleFeed(viewer: Viewer, regular: string[], shorts: string[], player: boolean) {
  const settings = settingsFor(viewer.id);
  const hidden = JSON.stringify(settings.home.channelRows.filter(row => !row.enabled).map(row => row.id));
  const scope = channelScope(viewer);

  function page(short: boolean, seen: string[], limit: number) {
    const items: VideoDto[] = [];
    const params = { viewerId: viewer.id, hidden, hideWatched: Number(settings.ui.hideWatched) };
    const format = formatFilter(short, params);
    while (items.length < limit) {
      const remaining = limit - items.length;
      const rows = repository.cycleRows(scope, format, { ...params, seen: JSON.stringify(seen) }, remaining);
      if (!rows.length && !seen.length) break;
      items.push(...rows.map(row => mapVideo(row, viewer)));
      // Only reset after the query has exhausted all eligible IDs in this cycle.
      seen = rows.length < remaining ? [] : seen.concat(rows.map(row => row.id));
    }
    return { items, seen };
  }

  return {
    regular: page(false, regular, player ? 0 : 12),
    shorts: page(true, shorts, settings.appearance.visibleSections.shorts ? (player ? 1 : 15) : 0),
  };
}

export function queryVideos(viewer: Viewer, options: QueryOptions): { items: VideoDto[]; total: number } {
  const where: string[] = [channelScope(viewer)];
  const params: Record<string, unknown> = { viewerId: viewer.id };
  if (options.channelId) { where.push('v.channel_id = @channelId'); params.channelId = options.channelId; }
  if (options.actorId) { where.push('v.id IN (SELECT video_id FROM video_actors WHERE actor_id = @actorId)'); params.actorId = options.actorId; }
  if (options.producerId) { where.push('v.id IN (SELECT video_id FROM video_producers WHERE producer_id = @producerId)'); params.producerId = options.producerId; }
  if (options.tagId) { where.push('v.id IN (SELECT video_id FROM video_tags WHERE tag_id = @tagId)'); params.tagId = options.tagId; }
  if (options.untagged) where.push('NOT EXISTS (SELECT 1 FROM video_tags WHERE video_id = v.id)');
  if (options.withoutActors) where.push('NOT EXISTS (SELECT 1 FROM video_actors WHERE video_id = v.id)');
  if (options.withoutProducers) where.push('NOT EXISTS (SELECT 1 FROM video_producers WHERE video_id = v.id)');
  if (options.search && options.search.trim()) {
    where.push("(v.title LIKE @search ESCAPE '\\' OR v.plot LIKE @search ESCAPE '\\' OR c.title LIKE @search ESCAPE '\\')");
    params.search = `%${options.search.trim().replace(/[\\%_]/g, (ch) => '\\' + ch)}%`;
  }
  if (options.watched === 'watched') where.push('COALESCE(p.watched, 0) = 1');
  if (options.watched === 'unwatched') where.push(repository.UNWATCHED);
  if (options.history) where.push('p.updated_at IS NOT NULL');
  if (typeof options.shorts === 'boolean') where.push(formatFilter(options.shorts, params));
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const limit = Math.min(200, Math.max(1, options.limit ?? settingsFor(viewer.id).ui.pageSize));
  const offset = Math.max(0, options.offset ?? 0);
  const total = repository.countVideoRows(whereSql, params);
  const rows = repository.queryVideoRows(whereSql, params, options.history ? 'p.updated_at DESC' : orderBy(options.sort ?? 'date_desc'), limit, offset);
  return { items: rows.map((row) => mapVideo(row, viewer)), total };
}
export function getVideo(viewer: Viewer, id: string): VideoRow | undefined { return repository.findVideo(id, viewer.id, videoScope(viewer)); }
export function continueWatching(viewer: Viewer, limit: number): VideoDto[] {
  const settings = settingsFor(viewer.id);
  return repository.continueWatchingRows(videoScope(viewer), { minPosition: settings.playback.resumeThresholdSeconds, threshold: settings.playback.watchedThreshold, limit, viewerId: viewer.id }).map((row) => mapVideo(row, viewer));
}
export function recentlyAdded(viewer: Viewer, limit: number, hideWatched: boolean): VideoDto[] { return repository.recentlyAddedRows(channelScope(viewer), hideWatched, { limit, viewerId: viewer.id }).map((row) => mapVideo(row, viewer)); }
export function rediscover(viewer: Viewer, limit: number): VideoDto[] { return repository.rediscoverRows(channelScope(viewer), { limit, viewerId: viewer.id }).map((row) => mapVideo(row, viewer)); }
export function actorsForVideo(videoId: string): ActorDto[] { return repository.actorsForVideo(videoId); }
export function producersForVideo(videoId: string): ProducerDto[] { return repository.producersForVideo(videoId); }
export function tagsForVideo(videoId: string): TagDto[] { return repository.tagsForVideo(videoId); }
export function saveProgress(userId: number, videoId: string, position: number, duration: number): void { const now = Date.now(); const watched = duration > 0 && position >= duration * settingsFor(userId).playback.watchedThreshold ? 1 : 0; repository.saveProgressRow({ userId, videoId, position, duration, watched, now, watchedAt: watched ? now : null }); }
export function setWatched(userId: number, videoId: string, watched: boolean, duration: number | null): void { const now = Date.now(); repository.setWatchedRow({ userId, videoId, position: 0, duration: duration ?? 0, watched: watched ? 1 : 0, now, watchedAt: watched ? now : null }); }
export function watchedTimes(userId: number): Map<string, number> { return new Map(repository.watchedProgressRows(userId).map((row) => [row.video_id, row.watched_at])); }
export const getThumbnailSource = repository.thumbnailSource;
export function isShortVideo(row: VideoRow): boolean { return isShort(row); }

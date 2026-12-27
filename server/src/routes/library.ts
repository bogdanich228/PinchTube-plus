/*
 * routes/library.ts — the API for browsing the library and recording progress.
 *
 *   GET  /api/home                  the home page's rows, built from the user's settings
 *   GET  /api/home/channels         every channel row with its on/off and pinned state
 *   GET  /api/videos                a page of videos: search, channel, sort, watched filter
 *   GET  /api/videos/:id            one video plus everything the player needs:
 *                                   the qualities on offer, playback settings, "up next"
 *   POST /api/videos/:id/progress   save how far into a video the user is
 *   POST /api/videos/:id/watched    mark a video watched / unwatched
 *   POST /api/videos/watched-times  when the given videos were marked watched
 *   GET  /api/channels              the channels the user may see
 *   GET  /api/channels/:id          one channel
 *   GET  /api/stats                 library counts
 *   GET  /api/stats/sizes           disk use per channel and codec (admin)
 * Video, catalog and library services own the queries and access rules.
 */

import type { FastifyInstance } from 'fastify';
import { execFile } from 'node:child_process';
import { config } from '../config.js';
import { APP_VERSION, BUILD_REVISION } from '../version.js';
import { hardwareCapabilities } from '../media/hwaccel.js';
import { probeTechnical, type TechnicalProbe } from '../library/ffprobe.js';
import { settingsFor } from '../modules/settings/settings.service.js';
import {
  canSeeChannel,
  actorsForVideo,
  producersForVideo,
  tagsForVideo,
  continueWatching,
  getVideo,
  cycleFeed,
  homeFeed,
  isExcludedVideo,
  mapVideo,
  queryVideos,
  recentlyAdded,
  rediscover,
  saveProgress,
  watchedTimes,
  setWatched,
  type SortKey,
} from '../modules/video/video.service.js';
import { getChannel, listChannels, type ChannelDto } from '../modules/catalog/catalog.service.js';
import { libraryStats, sizeBreakdown } from '../modules/library/library.service.js';
import { AUDIO_RENDITION, allowOriginal, renditionsFor, shortSide } from '../media/renditions.js';
import { updateVideoMetadata, type VideoMetadataBody } from '../modules/video/video-metadata.service.js';

const SORTS: SortKey[] = ['date_desc', 'date_asc', 'title_asc', 'title_desc', 'added_desc', 'added_asc'];
const SORT_SET: ReadonlySet<string> = new Set(SORTS);

interface IdParams { id: string; }
interface VideoListQuery { limit?: unknown; page?: unknown; history?: unknown; watched?: unknown; channel?: unknown; actor?: unknown; producer?: unknown; tag?: unknown; untagged?: unknown; withoutActors?: unknown; withoutProducers?: unknown; shorts?: unknown; q?: unknown; sort?: unknown; }
interface ChannelListQuery { order?: unknown; }
interface ProgressBody { position?: unknown; duration?: unknown; }
interface WatchedBody { watched?: unknown; }
interface WatchedTimesBody { ids?: unknown; }

let ffprobeVersion: string | null | undefined;
const technicalProbeCache = new Map<string, { value: TechnicalProbe | null; expires: number }>();
const technicalProbePending = new Map<string, Promise<TechnicalProbe | null>>();
async function technicalProbeFor(videoId: string, path: string): Promise<TechnicalProbe | null> {
  const cached = technicalProbeCache.get(videoId);
  if (cached && cached.expires > Date.now()) return cached.value;
  const pending = technicalProbePending.get(videoId);
  if (pending) return pending;
  const request = probeTechnical(path).then((value) => {
    if (technicalProbeCache.size >= 50) {
      const oldest = technicalProbeCache.keys().next().value;
      if (oldest) technicalProbeCache.delete(oldest);
    }
    technicalProbeCache.set(videoId, { value, expires: Date.now() + 5 * 60_000 });
    return value;
  }).finally(() => technicalProbePending.delete(videoId));
  technicalProbePending.set(videoId, request);
  return request;
}
async function detectedFfprobeVersion(): Promise<string | null> {
  if (ffprobeVersion !== undefined) return ffprobeVersion;
  ffprobeVersion = await new Promise((resolve) => execFile(config.ffprobe, ['-version'], { timeout: 5_000 }, (error, stdout) => {
    if (error) return resolve(null);
    const line = String(stdout).split('\n')[0] ?? '';
    resolve(line.replace(/^ffprobe\s+version\s+/i, '').trim() || null);
  }));
  return ffprobeVersion;
}

/** A sort from the address bar if it is a known one, else the user's default. */
function parseSort(raw: unknown, fallback: SortKey): SortKey {
  const value = typeof raw === 'string' ? raw : '';
  return isSortKey(value) ? value : fallback;
}

function isSortKey(value: string): value is SortKey {
  return SORT_SET.has(value);
}

/**
 * Pinned channels come first, in the order they were pinned; everything else
 * follows in whatever order `channelOrder` produced. Channels with no saved
 * entry are simply unpinned and visible, so a newly scanned channel appears on
 * its own without needing to be configured.
 */
function orderChannelRows(
  channels: ChannelDto[],
  saved: { id: string; enabled: boolean; pinned?: boolean }[],
  includeHidden = false,
): ChannelDto[] {
  const byId = new Map(channels.map((channel) => [channel.id, channel]));
  const settingFor = new Map(saved.map((entry) => [entry.id, entry]));

  const pinned: ChannelDto[] = [];
  for (const entry of saved) {
    if (!entry.pinned) continue;
    const channel = byId.get(entry.id);
    if (!channel) continue;
    if (entry.enabled === false && !includeHidden) continue;
    pinned.push(channel);
  }

  const pinnedIds = new Set(pinned.map((channel) => channel.id));
  const rest = channels.filter((channel) => {
    if (pinnedIds.has(channel.id)) return false;
    const entry = settingFor.get(channel.id);
    if (entry && entry.enabled === false && !includeHidden) return false;
    return true;
  });

  return [...pinned, ...rest];
}

export function registerLibraryRoutes(app: FastifyInstance): void {
  // Empty cursor starts a format, omitted cursor skips an exhausted format.
  app.get<{ Querystring: { seed: string; regular?: string; shorts?: string } }>('/api/home/feed', async (request, reply) => {
    const { seed, regular, shorts } = request.query;
    if (!/^\d{1,10}$/.test(seed) || [regular, shorts].some(value => value !== undefined && typeof value !== 'string')) {
      return reply.code(400).send({ error: 'Invalid feed parameters' });
    }
    return homeFeed(request.user!, Number(seed), regular, shorts);
  });

  app.post<{ Body: { regular?: string[]; shorts: string[]; player?: boolean } }>('/api/home/feed', async (request, reply) => {
    const { regular = [], shorts, player = false } = request.body ?? {};
    const validIds = (ids: unknown) => Array.isArray(ids) && ids.every(id => typeof id === 'string');
    if (!validIds(regular) || !validIds(shorts) || typeof player !== 'boolean') {
      return reply.code(400).send({ error: 'Invalid feed parameters' });
    }
    return cycleFeed(request.user!, regular, shorts, player);
  });

  // The home page: each enabled row in the user's chosen order. "Channels"
  // expands into one row per channel, pinned ones first.
  app.get('/api/home', async (request) => {
    const viewer = request.user!;
    const settings = settingsFor(viewer.id);
    const rows: unknown[] = [];

    for (const row of settings.home.rows) {
      if (!row.enabled) continue;

      if (row.id === 'continue') {
        const items = continueWatching(viewer, row.limit);
        if (items.length) rows.push({ id: 'continue', kind: 'videos', title: row.title, items });
      } else if (row.id === 'recent') {
        const items = recentlyAdded(viewer, row.limit, settings.ui.hideWatched);
        if (items.length) rows.push({ id: 'recent', kind: 'videos', title: row.title, items, link: '/videos?sort=added_desc' });
      } else if (row.id === 'random') {
        const items = rediscover(viewer, row.limit);
        if (items.length) rows.push({ id: 'random', kind: 'videos', title: row.title, items });
      } else if (row.id === 'channels') {
        const channels = orderChannelRows(
          listChannels(viewer, settings.home.channelOrder),
          settings.home.channelRows,
        ).slice(0, row.limit);
        const perChannel = row.videosPerChannel ?? 15;
        for (const channel of channels) {
          const { items } = queryVideos(viewer, {
            channelId: channel.id,
            sort: 'date_desc',
            limit: perChannel,
            watched: settings.ui.hideWatched ? 'unwatched' : 'all',
          });
          if (!items.length) continue;
          rows.push({
            id: `channel:${channel.id}`,
            kind: 'videos',
            title: channel.title,
            channel,
            items,
            link: `/channel/${channel.id}`,
          });
        }
      }
    }

    return { rows };
  });

  // The saved list controls order and visibility; anything not in it (a channel
  // added since the settings were last saved) follows on, visible by default.
  app.get('/api/home/channels', async (request) => {
    const viewer = request.user!;
    const settings = settingsFor(viewer.id);
    const all = listChannels(viewer, settings.home.channelOrder);
    const configured = new Map(settings.home.channelRows.map((row) => [row.id, row]));
    return {
      items: orderChannelRows(all, settings.home.channelRows, true).map((channel) => ({
        id: channel.id,
        title: channel.title,
        videoCount: channel.videoCount,
        enabled: configured.get(channel.id)?.enabled !== false,
        pinned: configured.get(channel.id)?.pinned === true,
      })),
    };
  });

  // A page of videos for the All videos, search and channel pages.
  app.get<{ Querystring: VideoListQuery }>('/api/videos', async (request) => {
    const q = request.query ?? {};
    const viewer = request.user!;
    const settings = settingsFor(viewer.id);
    const limit = Math.min(200, Math.max(1, parseInt(String(q.limit ?? settings.ui.pageSize), 10) || settings.ui.pageSize));
    const page = Math.min(100000, Math.max(1, parseInt(String(q.page ?? 1), 10) || 1));
    const history = q.history === '1';
    const watchedFilter = history
      ? 'all'
      : q.watched === 'watched' || q.watched === 'unwatched'
        ? q.watched
        : settings.ui.hideWatched
          ? 'unwatched'
          : 'all';

    const result = queryVideos(viewer, {
      channelId: q.channel ? String(q.channel) : undefined,
      actorId: q.actor ? String(q.actor) : undefined,
      producerId: q.producer ? String(q.producer) : undefined,
      tagId: q.tag ? String(q.tag) : undefined,
      untagged: q.untagged === '1',
      withoutActors: q.withoutActors === '1',
      withoutProducers: q.withoutProducers === '1',
      search: q.q ? String(q.q).slice(0, 200) : undefined,
      sort: parseSort(q.sort, settings.ui.defaultSort),
      watched: watchedFilter,
      history,
      shorts: q.shorts === '1' ? true : q.shorts === '0' ? false : undefined,
      limit,
      offset: (page - 1) * limit,
    });

    return { ...result, page, pageSize: limit };
  });

  // A deliberately small, anonymous diagnostics payload. Never expose the
  // source path, title, identifiers, logs, URLs or arbitrary media tags.
  app.get<{ Params: IdParams }>('/api/videos/:id/diagnostics', async (request, reply) => {
    const row = getVideo(request.user!, String(request.params.id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    const caps = hardwareCapabilities();
    const technical = await technicalProbeFor(row.id, row.path);
    return {
      applicationVersion: APP_VERSION,
      buildRevision: BUILD_REVISION,
      ffmpegVersion: caps.ffmpegVersion,
      ffprobeVersion: await detectedFfprobeVersion(),
      media: {
        container: row.container,
        videoCodec: row.vcodec,
        videoProfile: technical?.videoProfile ?? null,
        videoLevel: technical?.videoLevel ?? null,
        audioCodec: row.acodec,
        audioProfile: technical?.audioTracks[0]?.profile ?? null,
        width: row.width,
        height: row.height,
        fps: row.fps,
        bitrate: row.bitrate,
        duration: row.duration,
        colorDepth: technical?.colorDepth ?? null,
        pixelFormat: technical?.pixelFormat ?? null,
        colorSpace: technical?.colorSpace ?? null,
        hdr: technical?.hdr ?? null,
        fieldOrder: technical?.fieldOrder ?? null,
        audioTrackCount: technical?.audioTracks.length ?? null,
        audioTracks: technical?.audioTracks ?? [],
      },
    };
  });

  // Everything the watch page needs for one video.
  app.get<{ Params: IdParams }>('/api/videos/:id', async (request, reply) => {
    const { id } = request.params;
    const viewer = request.user!;
    const row = getVideo(viewer, String(id));
    if (!row && isExcludedVideo(viewer, String(id))) return reply.code(415).send({ error: 'Unsupported media' });
    if (!row) return reply.code(404).send({ error: 'Video not found' });

    const settings = settingsFor(viewer.id);
    const video = mapVideo(row, viewer);
    const renditions = renditionsFor(shortSide(row.width, row.height), settings.playback.maxQuality).map((r) => ({
      id: r.id,
      label: r.label,
      size: r.size,
      bitrate: r.bitrate,
    }));

    // What comes next in this channel, used for autoplay and the "up next" list.
    const upNext = queryVideos(viewer, { channelId: row.channel_id, shorts: false, sort: 'date_desc', limit: 25 }).items.filter(
      (v) => v.id !== video.id,
    );

    // The player's settings travel with the video, so the watch page needs one request.
    return {
      video,
      // False when the video was reached through a playlist that lets the
      // viewer play it without access to its channel, so the page does not
      // link to a channel page they cannot open.
      channelAccessible: canSeeChannel(viewer, row.channel_id),
      playback: {
        renditions,
        original: allowOriginal(settings.playback.maxQuality)
          ? {
              available: true,
              container: row.container,
              vcodec: row.vcodec,
              acodec: row.acodec,
              height: row.height,
              width: row.width,
              size: row.size,
            }
          : { available: false },
        defaults: {
          wifi: settings.playback.defaultQualityWifi,
          cellular: settings.playback.defaultQualityCellular,
        },
        audioOnly: { id: AUDIO_RENDITION.id, label: AUDIO_RENDITION.label, available: Boolean(row.acodec) },
        subtitlesDefault: settings.playback.subtitlesDefault,
        subtitleFontScale: settings.playback.subtitleFontScale,
        autoplayNext: settings.playback.autoplayNext,
        autoplayOnOpen: settings.playback.autoplayOnOpen,
        centerPlayButton: settings.playback.centerPlayButton,
        fadeOutSeconds: settings.playback.fadeOutSeconds,
        sponsorSkipPrompt: settings.playback.sponsorSkipPrompt,
        sponsorAutoSkip: settings.playback.sponsorAutoSkip,
        gestureVolume: settings.playback.gestureVolume,
        gestureBrightness: settings.playback.gestureBrightness,
        queueQuality: settings.playback.queueQuality,
        seekStep: settings.playback.seekStep,
        resumeThresholdSeconds: settings.playback.resumeThresholdSeconds,
      },
      upNext,
      actors: actorsForVideo(row.id),
      producers: producersForVideo(row.id),
      tags: tagsForVideo(row.id),
    };
  });

  // The administrator's editable copy, stored outside the read-only media mount.
  app.put<{ Params: IdParams; Body: VideoMetadataBody }>('/api/videos/:id/metadata', { config: { admin: true } }, async (request, reply) => {
    const result = updateVideoMetadata(request.user!, request.params.id, request.body ?? {});
    if ('error' in result) return reply.code(result.error === 'Video not found' ? 404 : 400).send(result);
    return result;
  });

  // Sent by the player every few seconds while playing, and when leaving the page.
  app.post<{ Params: IdParams; Body: ProgressBody }>('/api/videos/:id/progress', async (request, reply) => {
    const { id } = request.params;
    const body = request.body ?? {};
    const row = getVideo(request.user!, id);
    if (!row) return reply.code(404).send({ error: 'Video not found' });

    const finite = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
    const position = Math.max(0, finite(body.position));
    const duration = Math.max(0, finite(body.duration) || row.duration || 0);
    saveProgress(request.user!.id, row.id, position, duration);
    return { ok: true };
  });

  // Tells the web app which of its downloads have been watched since it saved
  // them, for the "delete downloads once watched" setting (features/downloads/offline.ts).
  app.post<{ Body: WatchedTimesBody }>('/api/videos/watched-times', async (request) => {
    const ids = request.body?.ids;
    const times = watchedTimes(request.user!.id);
    const items: Record<string, number> = {};
    if (Array.isArray(ids)) {
      for (const id of ids) {
        const time = typeof id === 'string' ? times.get(id) : undefined;
        if (time !== undefined) items[id] = time;
      }
    }
    return { items };
  });

  // The "Mark as watched / unwatched" menu items.
  app.post<{ Params: IdParams; Body: WatchedBody }>('/api/videos/:id/watched', async (request, reply) => {
    const { id } = request.params;
    const body = request.body ?? {};
    const row = getVideo(request.user!, id);
    if (!row) return reply.code(404).send({ error: 'Video not found' });

    setWatched(request.user!.id, row.id, body.watched !== false, row.duration);
    return { ok: true };
  });

  // The Channels page.
  app.get<{ Querystring: ChannelListQuery }>('/api/channels', async (request) => {
    const q = request.query ?? {};
    const order = q.order === 'recent' ? 'recent' : 'name';
    return { items: listChannels(request.user!, order) };
  });

  // One channel's header (its videos come from /api/videos?channel=…).
  app.get<{ Params: IdParams }>('/api/channels/:id', async (request, reply) => {
    const { id } = request.params;
    const channel = getChannel(request.user!, id);
    if (!channel) return reply.code(404).send({ error: 'Channel not found' });
    return { channel };
  });

  app.get('/api/stats', async (request) => libraryStats(request.user!));

  // Part of the System section, which is for administrators only.
  app.get('/api/stats/sizes', { config: { admin: true } }, async () => sizeBreakdown());
}

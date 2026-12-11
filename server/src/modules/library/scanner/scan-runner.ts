import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from '../../../config.js';
import { channelEdit, editedArt } from '../../../lib/channel-edits.js';
import { chaptersFromDescription, chaptersFromProbe, isYoutubeId, youtubeIdFromName } from '../../../library/chapters.js';
import { probe } from '../../../library/ffprobe.js';
import { readChannelNfo, readVideoNfo, writeVideoNfo, type VideoNfo } from '../../../library/nfo.js';
import { getSettings } from '../../settings/settings.service.js';
import { findImage, groupVideoFiles, isPartialDownload, pool, VIDEO_EXT } from './scan-files.js';
import {
  channelForRefresh,
  findVideo,
  isUnchangedDirectory,
  knownVideoCount,
  markScanLogicVersion,
  mirrorVideoRelationships,
  removeStaleEntries,
  restoreVideoRelationships,
  saveChannel,
  saveRefreshedVideoMetadata,
  saveScanDirectory,
  saveVideo,
  touchDirectory,
  videoForMetadataRefresh,
} from './scan-persistence.js';
import { finishScanState, scanState, startScanState } from './scan-state.js';
import type { GroupedVideoFiles, ScanState } from './scan.types.js';

const MAX_DEPTH = 4;
const PROBE_CONCURRENCY = 4;

export { scanState } from './scan-state.js';
export type { ScanState } from './scan.types.js';
export { needsFullRescan } from './scan-persistence.js';

export function idFor(kind: string, key: string): string {
  return crypto.createHash('sha1').update(kind + ':' + key).digest('hex').slice(0, 20);
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

export function infoNfoPath(root: string, mediaFile: string): string {
  const relative = path.relative(root, mediaFile);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Video is outside the media folder');
  }
  const parsed = path.parse(relative);
  return path.join(paths.info, parsed.dir, `${parsed.name}.nfo`);
}

async function ensureInfoNfo(target: string, source: string | undefined, fallback: VideoNfo): Promise<VideoNfo | null> {
  try {
    await fsp.access(target, fs.constants.F_OK);
    return readVideoNfo(target);
  } catch {
    /* first time this video is seen */
  }
  await fsp.mkdir(path.dirname(target), { recursive: true });
  if (source) {
    try {
      await fsp.copyFile(source, target, fs.constants.COPYFILE_EXCL);
    } catch (error: unknown) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    }
  } else {
    try {
      writeVideoNfo(target, fallback);
    } catch (error: unknown) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    }
  }
  return readVideoNfo(target);
}

function prettifyName(base: string): string {
  return base
    .replace(/^s\d{2,4}e\d+\s*-\s*/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}\s*-\s*/, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function runScan(options: { full?: boolean } = {}): Promise<ScanState> {
  if (scanState.running) return scanState;
  const full = options.full === true;
  const root = getSettings().library.mediaPath;
  const startedAt = Date.now();
  startScanState(full, startedAt);

  try {
    const rootStat = await fsp.stat(root).catch(() => null);
    if (!rootStat || !rootStat.isDirectory()) {
      throw new Error('Media folder "' + root + '" does not exist or is not a directory');
    }
    scanState.phase = 'reading channels';
    const entries = await fsp.readdir(root, { withFileTypes: true });
    const channelDirs = entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    if (channelDirs.length === 0 && knownVideoCount() > 0) {
      throw new Error(
        'The media folder "' + root + '" is empty, so nothing was removed. Check the drive or share is mounted.',
      );
    }
    for (const folder of channelDirs) {
      scanState.currentPath = folder;
      scanState.phase = 'scanning ' + folder;
      await scanChannel(root, folder, startedAt, full);
      scanState.channelsSeen += 1;
    }
    scanState.phase = 'removing stale entries';
    scanState.videosRemoved = removeStaleEntries(startedAt);
    if (full) markScanLogicVersion();
    scanState.phase = 'idle';
    finishScanState(null);
  } catch (error: unknown) {
    finishScanState(error);
  }
  return scanState;
}

async function scanChannel(root: string, folder: string, startedAt: number, full: boolean): Promise<void> {
  const channelPath = path.join(root, folder);
  const channelId = idFor('channel', folder);
  await recordChannel(channelPath, folder, channelId, startedAt);
  await scanDirectory(root, channelPath, channelId, startedAt, full, 0);
}

async function recordChannel(channelPath: string, folder: string, channelId: string, seenAt: number): Promise<void> {
  const nfoPath = path.join(channelPath, 'tvshow.nfo');
  let nfoMtime: number | null = null;
  let nfo = null as ReturnType<typeof readChannelNfo>;
  try {
    const stat = await fsp.stat(nfoPath);
    nfoMtime = Math.floor(stat.mtimeMs);
    nfo = readChannelNfo(nfoPath);
  } catch {
    /* channel has no tvshow.nfo — fall back to the folder name */
  }
  const [poster, banner, fanart] = await Promise.all([
    findImage(channelPath, ['poster', 'folder', 'cover']),
    findImage(channelPath, ['banner']),
    findImage(channelPath, ['fanart', 'backdrop']),
  ]);
  const edit = channelEdit(channelId);
  saveChannel({
    id: channelId,
    folder,
    path: channelPath,
    title: edit.title ?? ((nfo && nfo.title) || prettifyName(folder)),
    plot: edit.plot !== null ? edit.plot || null : (nfo && nfo.plot) || null,
    poster: editedArt(channelId, 'poster') ?? poster,
    banner: editedArt(channelId, 'banner') ?? banner,
    fanart: editedArt(channelId, 'fanart') ?? fanart,
    nfo_mtime: nfoMtime,
    last_seen: seenAt,
  });
}

export async function refreshChannel(channelId: string): Promise<void> {
  const row = channelForRefresh(channelId);
  if (row) await recordChannel(row.path, row.folder, channelId, row.last_seen);
}

async function scanDirectory(root: string, dir: string, channelId: string, startedAt: number, full: boolean, depth: number): Promise<void> {
  if (depth > MAX_DEPTH) return;
  let stat: fs.Stats;
  try { stat = await fsp.stat(dir); } catch { return; }
  const dirMtime = Math.floor(stat.mtimeMs);
  let entries: fs.Dirent[];
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  const subdirs = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'));
  const files = entries.filter((entry) => entry.isFile() && !entry.name.startsWith('.'));
  const hasVideos = files.some((file) => VIDEO_EXT.has(path.extname(file.name).toLowerCase()) && !isPartialDownload(file.name));
  if (hasVideos) {
    if (isUnchangedDirectory(dir, dirMtime, full)) touchDirectory(dir, dirMtime, startedAt);
    else {
      await scanVideoDirectory(root, dir, channelId, startedAt, files);
      saveScanDirectory(dir, dirMtime, startedAt);
    }
  }
  for (const subdir of subdirs) {
    await scanDirectory(root, path.join(dir, subdir.name), channelId, startedAt, full, depth + 1);
  }
}

async function scanVideoDirectory(root: string, dir: string, channelId: string, startedAt: number, files: fs.Dirent[]): Promise<void> {
  const season = path.basename(dir);
  await pool(groupVideoFiles(dir, files), PROBE_CONCURRENCY, async ({ base, group }) => {
    await scanVideo(root, dir, channelId, season, startedAt, base, group);
  });
}

async function scanVideo(root: string, dir: string, channelId: string, season: string, startedAt: number, base: string, group: GroupedVideoFiles): Promise<void> {
  const file = group.video as string;
  let stat: fs.Stats;
  try { stat = await fsp.stat(file); } catch { return; }
  const relPath = toPosix(path.relative(root, file));
  const id = idFor('video', relPath);
  const mtime = Math.floor(stat.mtimeMs);
  const existing = findVideo(id);
  const contentChanged = !existing || existing.mtime !== mtime || existing.size !== stat.size;
  const info = contentChanged || existing?.duration == null || existing?.chapters == null ? await probe(file) : null;
  const sourceNfo = group.nfo ? readVideoNfo(group.nfo) : null;
  const infoPath = infoNfoPath(root, file);
  const nfo = await ensureInfoNfo(infoPath, group.nfo, {
    title: sourceNfo?.title ?? prettifyName(base), plot: sourceNfo?.plot ?? null, credits: sourceNfo?.credits ?? null,
    aired: sourceNfo?.aired ?? mtime, showTitle: sourceNfo?.showTitle ?? null,
    youtubeId: sourceNfo?.youtubeId ?? youtubeIdFromName(base), sourceUrl: sourceNfo?.sourceUrl ?? null,
    season: sourceNfo?.season ?? null, episode: sourceNfo?.episode ?? null,
  });
  const plot = (nfo && nfo.plot) || null;
  let chapters: string | null = null;
  if (info) {
    const duration = info.duration ?? null;
    const embedded = chaptersFromProbe(info.chapters, duration);
    chapters = JSON.stringify(embedded.length ? embedded : chaptersFromDescription(plot, duration));
  }
  const nfoId = nfo ? nfo.youtubeId : null;
  const youtubeId = isYoutubeId(nfoId) ? nfoId : youtubeIdFromName(base);
  saveVideo({
    id, channel_id: channelId, path: file, dir, rel_path: relPath, season,
    title: (nfo && nfo.title) || prettifyName(base), plot, aired: (nfo && nfo.aired) || mtime,
    duration: info ? info.duration : null, width: info ? info.width : null, height: info ? info.height : null,
    fps: info ? info.fps : null, vcodec: info ? info.vcodec : null, acodec: info ? info.acodec : null,
    container: info ? info.container : null, bitrate: info ? info.bitrate : null, size: stat.size, mtime,
    thumb: group.thumb || null, subtitles: group.subtitles.length ? JSON.stringify(group.subtitles) : null,
    youtube_id: youtubeId, source_url: nfo?.sourceUrl ?? null, chapters, short_mode: nfo?.shortMode ?? existing?.short_mode ?? 'auto', added_at: mtime, last_seen: startedAt,
  });
  restoreVideoRelationships(id, nfo);
  mirrorVideoRelationships(infoPath, id, nfo);
  if (existing) scanState.videosUpdated += 1;
  else scanState.videosAdded += 1;
}

export function refreshVideoMetadata(videoId: string): void {
  const row = videoForMetadataRefresh(videoId);
  if (!row) return;
  const root = getSettings().library.mediaPath;
  let nfo: VideoNfo | null = null;
  try { nfo = readVideoNfo(infoNfoPath(root, row.path)); } catch { return; }
  if (!nfo) return;
  const title = nfo.title || row.title;
  const plot = nfo.plot || null;
  const youtubeId = isYoutubeId(nfo.youtubeId) ? nfo.youtubeId : youtubeIdFromName(path.parse(row.path).name);
  const chapters = JSON.stringify(chaptersFromDescription(plot, row.duration));
  saveRefreshedVideoMetadata([title, plot, nfo.aired ?? row.aired, youtubeId, nfo.sourceUrl, chapters, videoId]);
}

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from '../../../config.js';
import { channelEdit, editedArt } from '../../../lib/channel-edits.js';
import { chaptersFromDescription, chaptersFromProbe, isYoutubeId, youtubeIdFromName } from '../../../library/chapters.js';
import { inspectMedia, isStillFormat, mediaExclusion, mediaInfo, PROBE_CONCURRENCY } from '../../../library/ffprobe.js';
import { readChannelNfo, readVideoNfo, writeVideoNfo, type VideoNfo } from '../../../library/nfo.js';
import { getSettings } from '../../settings/settings.service.js';
import { findImage, groupVideoFiles, isPartialDownload, pool, VIDEO_EXT } from './scan-files.js';
import {
  channelForRefresh,
  excludeScannedVideo,
  findVideo,
  isUnchangedDirectory,
  knownVideoCount,
  markScanLogicVersion,
  preserveScannedChannel,
  preserveScannedSubtree,
  preserveScannedVideo,
  removeStaleEntries,
  saveChannel,
  saveRefreshedVideoMetadata,
  saveScanDirectory,
  saveScannedVideo,
  videoForMetadataRefresh,
} from './scan-persistence.js';
import { finishScanState, scanState, startScanState } from './scan-state.js';
import { clearScanIssue, errorDetail, saveScanIssue, scanIssue } from './scan-issues.repository.js';
import { channelDirectory, fileInChannel, MAX_SCAN_DEPTH, mediaEntry, relativeWithin } from './scan-paths.js';
import type { GroupedVideoFiles, ScanState } from './scan.types.js';

export { scanState } from './scan-state.js';
export type { ScanState } from './scan.types.js';
export { needsFullRescan } from './scan-persistence.js';

export let scopedScanChannel: string | null = null;
export let scopedScanFile: string | null = null;
type ScanMode = 'incremental' | 'full' | 'targeted';

export function idFor(kind: string, key: string): string {
  return crypto.createHash('sha1').update(kind + ':' + key).digest('hex').slice(0, 20);
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

export function infoNfoPath(root: string, mediaFile: string): string {
  const relative = relativeWithin(root, mediaFile);
  if (!relative) throw new Error('Video is outside the media folder');
  // A stable short name leaves room for the suffix used by atomic NFO writes.
  const id = idFor('video', toPosix(relative));
  return path.join(paths.info, '.videos', path.dirname(relative), `${id}.nfo`);
}

function legacyInfoNfoPath(root: string, mediaFile: string): string {
  const relative = relativeWithin(root, mediaFile);
  if (!relative) throw new Error('Video is outside the media folder');
  const parsed = path.parse(relative);
  return path.join(paths.info, parsed.dir, `${parsed.name}.nfo`);
}

export function readInfoNfo(root: string, file: string): VideoNfo | null {
  return readVideoNfo(infoNfoPath(root, file)) ?? readVideoNfo(legacyInfoNfoPath(root, file));
}

async function ensureInfoNfo(target: string, legacy: string, source: string | undefined, fallback: VideoNfo) {
  try {
    await fsp.access(target, fs.constants.R_OK);
    const nfo = readVideoNfo(target);
    if (!nfo) throw new Error('The editable NFO could not be read');
    return { nfo, warning: null };
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error;
  }
  for (const candidate of [legacy, source]) {
    if (!candidate) continue;
    try {
      await fsp.access(candidate, fs.constants.R_OK);
    } catch (error) {
      if (candidate === legacy && (hasErrorCode(error, 'ENOENT') || hasErrorCode(error, 'ENAMETOOLONG'))) continue;
      writeVideoNfo(target, fallback);
      return { nfo: fallback, warning: errorDetail(error) };
    }
    const nfo = readVideoNfo(candidate);
    if (nfo) {
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.copyFile(candidate, target, fs.constants.COPYFILE_EXCL);
      return { nfo, warning: null };
    }
    writeVideoNfo(target, fallback);
    return { nfo: fallback, warning: `Could not read source NFO: ${candidate}` };
  }
  writeVideoNfo(target, fallback);
  return { nfo: fallback, warning: null };
}

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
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
  scopedScanChannel = null;
  scopedScanFile = null;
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
      await scanChannel(root, folder, idFor('channel', folder), startedAt, full ? 'full' : 'incremental');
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

async function scanChannel(root: string, folder: string, channelId: string, startedAt: number, mode: ScanMode): Promise<void> {
  const channelPath = channelDirectory(root, folder);
  try {
    const stat = await mediaEntry(root, channelPath);
    if (!stat.isDirectory()) throw new Error('Not a media directory');
  } catch (error) {
    const previous = channelForRefresh(channelId);
    if (previous) {
      saveScanIssue(channelId, channelPath, 'access', errorDetail(error), undefined, true);
      preserveScannedSubtree(channelId, channelPath, channelPath + path.sep, startedAt);
      preserveScannedChannel(channelId, startedAt);
    }
    return;
  }
  await recordChannel(channelPath, folder, channelId, startedAt);
  await scanDirectory(root, channelPath, channelId, startedAt, mode, 0);
}

export function startChannelScan(root: string, folder: string, channelId: string, relative?: string): boolean {
  if (scanState.running) return false;
  const directory = channelDirectory(root, folder);
  const file = relative === undefined ? null : fileInChannel(directory, relative);
  const startedAt = Date.now();
  scopedScanChannel = folder;
  scopedScanFile = file;
  startScanState(true, startedAt);
  scanState.currentPath = folder;
  scanState.phase = 'scanning ' + folder;
  void (async () => {
    try {
      if (file) await scanSingleFile(root, directory, channelId, file, startedAt);
      else {
        await scanChannel(root, folder, channelId, startedAt, 'targeted');
        scanState.channelsSeen = 1;
      }
      scanState.phase = 'idle';
      finishScanState(null);
    } catch (error) {
      finishScanState(error);
    }
  })();
  return true;
}

async function recordChannel(channelPath: string, folder: string, channelId: string, seenAt: number): Promise<void> {
  const nfoPath = path.join(channelPath, 'tvshow.nfo');
  let nfoMtime: number | null = null;
  let nfo = null as ReturnType<typeof readChannelNfo>;
  try {
    const stat = await fsp.lstat(nfoPath);
    if (!stat.isFile()) throw new Error('Not a regular NFO file');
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

function scanFiles(entries: fs.Dirent[]): fs.Dirent[] {
  return entries.filter((entry) => entry.isFile() && !entry.name.startsWith('.'));
}

export function scanExclusion(channel: string, file: string): 'hiddenPath' | 'depth' | 'partial' | 'unsupported' | null {
  const relative = path.relative(channel, file);
  const parts = relative.split(path.sep);
  const name = path.basename(file);
  if (parts.some((part) => part.startsWith('.'))) return 'hiddenPath';
  if (parts.length - 1 > MAX_SCAN_DEPTH) return 'depth';
  if (isPartialDownload(name)) return 'partial';
  if (!VIDEO_EXT.has(path.extname(name).toLowerCase())) return 'unsupported';
  return null;
}

async function scanSingleFile(root: string, channel: string, channelId: string, file: string, startedAt: number): Promise<void> {
  if (scanExclusion(channel, file)) return;
  const dir = path.dirname(file);
  let entries: fs.Dirent[];
  try {
    const stat = await mediaEntry(root, file);
    if (!stat.isFile()) throw new Error('Not a regular media file');
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (error) {
    saveScanIssue(channelId, file, 'access', errorDetail(error));
    return;
  }
  const candidate = groupVideoFiles(dir, scanFiles(entries)).find(({ group }) => group.video === file);
  if (!candidate) {
    saveScanIssue(channelId, file, 'access', 'The file was no longer available in the directory during the scan');
    return;
  }
  await processVideo(root, dir, channelId, startedAt, candidate, 'targeted', false);
}

async function scanDirectory(root: string, dir: string, channelId: string, startedAt: number, mode: ScanMode, depth: number): Promise<void> {
  if (depth > MAX_SCAN_DEPTH) return;
  let stat: fs.Stats;
  let entries: fs.Dirent[];
  try {
    stat = await mediaEntry(root, dir);
    if (!stat.isDirectory()) throw new Error('Not a media directory');
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (error) {
    saveScanIssue(channelId, dir, 'access', errorDetail(error), undefined, true);
    preserveScannedSubtree(channelId, dir, dir + path.sep, startedAt);
    return;
  }
  clearScanIssue(dir);
  const dirMtime = Math.floor(stat.mtimeMs);
  const unchanged = isUnchangedDirectory(dir, dirMtime, mode !== 'incremental');
  const candidates = groupVideoFiles(dir, scanFiles(entries));
  await pool(candidates, PROBE_CONCURRENCY, (candidate) =>
    processVideo(root, dir, channelId, startedAt, candidate, mode, unchanged));
  saveScanDirectory(dir, dirMtime, startedAt);
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      await scanDirectory(root, path.join(dir, entry.name), channelId, startedAt, mode, depth + 1);
    }
  }
}

async function processVideo(root: string, dir: string, channelId: string, startedAt: number,
  { base, group }: { base: string; group: GroupedVideoFiles },
  mode: ScanMode, unchangedDirectory: boolean): Promise<void> {
  const file = group.video;
  let stat: fs.Stats;
  try {
    stat = await mediaEntry(root, file);
    if (!stat.isFile()) throw new Error('Not a regular media file');
    await fsp.access(file, fs.constants.R_OK);
  } catch (error) {
    saveScanIssue(channelId, file, 'access', errorDetail(error));
    preserveScannedVideo(channelId, file, startedAt);
    return;
  }
  const relPath = toPosix(path.relative(root, file));
  const id = idFor('video', relPath);
  const mtime = Math.floor(stat.mtimeMs);
  const existing = findVideo(id);
  const previous = scanIssue(file);
  const contentChanged = !existing || existing.mtime !== mtime || existing.size !== stat.size;
  const legacyImage = isStillFormat(existing?.container);
  if (!legacyImage && mode === 'incremental' && previous?.kind === 'metadata' && previous.size === stat.size && previous.mtime === mtime) {
    preserveScannedVideo(channelId, file, startedAt);
    return;
  }
  if (!legacyImage && unchangedDirectory && !contentChanged && existing?.vcodec && existing.chapters !== null && !previous) {
    preserveScannedVideo(channelId, file, startedAt);
    return;
  }
  try {
    const needsProbe = mode !== 'incremental' || legacyImage || contentChanged || !existing?.vcodec || existing.chapters === null || Boolean(previous);
    const result = needsProbe ? await inspectMedia(file, () => mediaEntry(root, file)) : null;
    const info = result?.data ? mediaInfo(result.data) : null;
    if (result && !info) {
      const reason = mediaExclusion(result);
      if (reason) {
        saveScanIssue(channelId, file, 'metadata', reason, stat);
        if (existing) excludeScannedVideo(channelId, file, startedAt);
        return;
      }
      saveScanIssue(channelId, file, result.accessError ? 'access' : 'metadata',
        result.error ?? 'FFprobe found no video stream', stat);
      preserveScannedVideo(channelId, file, startedAt);
      return;
    }
    const infoPath = infoNfoPath(root, file);
    const legacy = legacyInfoNfoPath(root, file);
    let metadata: Awaited<ReturnType<typeof ensureInfoNfo>>;
    try {
      metadata = await ensureInfoNfo(infoPath, legacy, group.nfo, {
        title: prettifyName(base), plot: null, credits: null, aired: mtime, showTitle: null,
        youtubeId: youtubeIdFromName(base), sourceUrl: null, season: null, episode: null,
      });
    } catch (error) {
      saveScanIssue(channelId, file, 'metadata', errorDetail(error));
      preserveScannedVideo(channelId, file, startedAt);
      return;
    }
    const { nfo, warning } = metadata;
    const plot = nfo.plot || null;
    let chapters: string | null = null;
    if (info) {
      const duration = info.duration ?? null;
      const embedded = chaptersFromProbe(info.chapters, duration);
      chapters = JSON.stringify(embedded.length ? embedded : chaptersFromDescription(plot, duration));
    }
    const nfoId = nfo.youtubeId;
    const youtubeId = isYoutubeId(nfoId) ? nfoId : youtubeIdFromName(base);
    saveScannedVideo({
      id, channel_id: channelId, path: file, dir, rel_path: relPath, season: path.basename(dir),
      title: nfo.title || prettifyName(base), plot, aired: nfo.aired || mtime,
      duration: info ? info.duration : null, width: info ? info.width : null, height: info ? info.height : null,
      fps: info ? info.fps : null, vcodec: info ? info.vcodec : null, acodec: info ? info.acodec : null,
      container: info ? info.container : null, bitrate: info ? info.bitrate : null, size: stat.size, mtime,
      thumb: group.thumb || null, subtitles: group.subtitles.length ? JSON.stringify(group.subtitles) : null,
      youtube_id: youtubeId, source_url: nfo.sourceUrl, chapters, short_mode: nfo.shortMode ?? existing?.short_mode ?? 'auto', added_at: mtime, last_seen: startedAt,
    }, nfo, infoPath);
    if (existing) scanState.videosUpdated += 1;
    else scanState.videosAdded += 1;
    if (warning) saveScanIssue(channelId, file, 'metadata', warning, stat);
    else clearScanIssue(file);
  } catch (error) {
    saveScanIssue(channelId, file, 'scan', errorDetail(error), stat);
    preserveScannedVideo(channelId, file, startedAt);
  }
}

export function refreshVideoMetadata(videoId: string): void {
  const row = videoForMetadataRefresh(videoId);
  if (!row) return;
  const root = getSettings().library.mediaPath;
  let nfo: VideoNfo | null = null;
  try { nfo = readInfoNfo(root, row.path); } catch { return; }
  if (!nfo) return;
  const title = nfo.title || row.title;
  const plot = nfo.plot || null;
  const youtubeId = isYoutubeId(nfo.youtubeId) ? nfo.youtubeId : youtubeIdFromName(path.parse(row.path).name);
  const chapters = JSON.stringify(chaptersFromDescription(plot, row.duration));
  saveRefreshedVideoMetadata([title, plot, nfo.aired ?? row.aired, youtubeId, nfo.sourceUrl, chapters, videoId]);
}

import { constants } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { inspectMedia, mediaInfo } from '../../library/ffprobe.js';
import { getSettings } from '../settings/settings.service.js';
import { channelIndex, type Viewer } from '../video/video.service.js';
import { pool } from './scanner/scan-files.js';
import { channelScanIssues, errorDetail, type ScanIssue } from './scanner/scan-issues.repository.js';
import { channelForRefresh } from './scanner/scan-persistence.js';
import { channelDirectory, fileInChannel, mediaEntry, relativeWithin, UnsafeMediaPath } from './scanner/scan-paths.js';
import { scanExclusion, scopedScanChannel, scopedScanFile, startChannelScan } from './scanner/scan-runner.js';
import { scanState } from './scanner/scan-state.js';

export class DiagnosticsBusy extends Error {}

interface DiskEntry {
  relativePath: string;
  size: number | null;
  mtime: number | null;
  present: boolean;
  issue?: { code: 'symlink' | 'access' | 'unknown'; detail?: string };
}

interface Inventory {
  files: DiskEntry[];
  directories: { relativePath: string; detail: string }[];
}

type Status = 'indexed' | 'excluded' | 'pending' | 'metadata' | 'access' | 'unsupported' | 'unindexed' | 'missing' | 'unknown';
type Reason = Status | 'hiddenPath' | 'depth' | 'partial' | 'symlink' | 'hiddenWatched' | 'scan' | 'staticImage' | 'invalidMedia';
interface FileDiagnostic {
  name: string;
  relativePath: string;
  size: number | null;
  extension: string;
  status: Status;
  reason: Reason | null;
  detail: string | null;
  inLibrary: boolean;
  canRescan: boolean;
  canInspect: boolean;
}

function channelContext(id: string) {
  const channel = channelForRefresh(id);
  if (!channel) return null;
  const root = getSettings().library.mediaPath;
  const directory = channelDirectory(root, channel.folder);
  if (path.resolve(directory) !== path.resolve(channel.path)) return null;
  return { id, root, directory, channel };
}

type ChannelContext = NonNullable<ReturnType<typeof channelContext>>;

async function inventoryFor({ root, directory }: ChannelContext): Promise<Inventory> {
  const files: DiskEntry[] = [];
  const directories: Inventory['directories'] = [];
  const pending = [directory];
  while (pending.length) {
    const dir = pending.pop()!;
    try {
      const stat = await mediaEntry(root, dir);
      if (!stat.isDirectory()) throw new UnsafeMediaPath('Not a media directory');
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      await pool(entries, 8, async (entry) => {
        const file = path.join(dir, entry.name);
        const relativePath = path.relative(directory, file);
        if (entry.isDirectory()) {
          pending.push(file);
          return;
        }
        if (entry.isSymbolicLink()) {
          files.push({ relativePath, size: null, mtime: null, present: false, issue: { code: 'symlink' } });
          return;
        }
        if (!entry.isFile()) return;
        const row: DiskEntry = { relativePath, size: null, mtime: null, present: true };
        try {
          const fileStat = await fsp.lstat(file);
          if (fileStat.isSymbolicLink()) {
            files.push({ ...row, present: false, issue: { code: 'symlink' } });
            return;
          }
          if (!fileStat.isFile()) return;
          row.size = fileStat.size;
          row.mtime = Math.floor(fileStat.mtimeMs);
          await fsp.access(file, constants.R_OK);
        } catch (error) {
          const code = error instanceof Error && 'code' in error ? error.code : null;
          if (code === 'ENOENT' && row.size === null) return;
          row.issue = { code: code === 'EACCES' || code === 'EPERM' ? 'access' : 'unknown', detail: errorDetail(error) };
        }
        files.push(row);
      });
    } catch (error) {
      directories.push({ relativePath: path.relative(directory, dir), detail: errorDetail(error) });
    }
  }
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath) ||
    Number(a.relativePath > b.relativePath) - Number(a.relativePath < b.relativePath));
  directories.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return { files, directories };
}

const cache = new Map<string, { inventory: Inventory; expires: number; scanFinishedAt: number | null }>();
const inFlight = new Map<string, Promise<Inventory>>();
let inspecting = false;

async function getInventory(context: ChannelContext, refresh: boolean): Promise<Inventory> {
  const key = context.directory;
  const pending = inFlight.get(key);
  if (pending) return pending;
  const cached = cache.get(key);
  if (!refresh && cached && cached.expires > Date.now() && cached.scanFinishedAt === scanState.finishedAt) {
    return cached.inventory;
  }
  if (inFlight.size >= 2) throw new DiagnosticsBusy();
  const scanFinishedAt = scanState.finishedAt;
  const request = inventoryFor(context).then((inventory) => {
    cache.delete(key);
    if (cache.size >= 4) cache.delete(cache.keys().next().value!);
    cache.set(key, { inventory, expires: Date.now() + 60_000, scanFinishedAt });
    return inventory;
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}

function classify(context: ChannelContext, disk: DiskEntry | undefined, row: ReturnType<typeof channelIndex>[number] | undefined,
  issue: ScanIssue | undefined, directoryError: string | undefined, pending: boolean): FileDiagnostic {
  const relativePath = disk?.relativePath ?? path.relative(context.directory, row!.path);
  const name = path.basename(relativePath);
  const file = path.join(context.directory, relativePath);
  const exclusion = scanExclusion(context.directory, file);
  const inLibrary = Boolean(row?.visible);
  const result: FileDiagnostic = {
    name, relativePath, extension: path.extname(name).toLowerCase(),
    size: disk ? disk.size : row?.size ?? null,
    status: 'unknown', reason: 'unknown', detail: null, inLibrary,
    canRescan: Boolean(disk?.present && !exclusion),
    canInspect: Boolean(disk?.present && !disk.issue),
  };

  if (disk?.issue) {
    return { ...result, status: disk.issue.code === 'symlink' ? 'access' : disk.issue.code,
      reason: disk.issue.code, detail: disk.issue.detail ?? null };
  }
  if (!disk) {
    return directoryError
      ? { ...result, status: 'access', reason: 'access', detail: directoryError }
      : { ...result, status: 'missing', reason: 'missing' };
  }
  if (issue && (issue.mtime === null || (issue.mtime === disk.mtime && issue.size === disk.size))) {
    if (issue.kind === 'metadata' && (issue.detail === 'staticImage' || issue.detail === 'invalidMedia')) {
      return { ...result, status: 'unsupported', reason: issue.detail, inLibrary: false };
    }
    return { ...result, status: issue.kind === 'scan' ? 'unknown' : issue.kind, reason: issue.kind, detail: issue.detail };
  }
  if (row) {
    return row.visible ? { ...result, status: 'indexed', reason: null }
      : { ...result, status: 'excluded', reason: 'hiddenWatched' };
  }
  if (exclusion) {
    const status = exclusion === 'partial' ? 'pending' : exclusion === 'unsupported' ? 'unsupported' : 'unindexed';
    return { ...result, status, reason: exclusion };
  }
  if (pending) return { ...result, status: 'pending', reason: 'pending' };
  return { ...result, status: 'unindexed' };
}

export interface DiagnosticsQuery {
  tab?: string;
  page?: string;
  q?: string;
  extension?: string;
  status?: string;
  refresh?: string;
}

export async function channelDiagnostics(viewer: Viewer, id: string, query: DiagnosticsQuery) {
  const context = channelContext(id);
  if (!context) return null;
  const inventory = await getInventory(context, query.refresh === '1');
  const records = channelIndex(viewer, id);
  const byPath = new Map(records.map((row) => [row.path, row]));
  const issues = channelScanIssues(id);
  const byIssue = new Map(issues.filter((issue) => !issue.directory).map((issue) => [issue.path, issue]));
  const directoryFailures = new Map(inventory.directories.map((entry) => [entry.relativePath, entry.detail]));
  const links = new Set(inventory.files.filter((file) => file.issue?.code === 'symlink').map((file) => file.relativePath));
  const running = scanState.running;
  const pending = running && scanState.currentPath === context.channel.folder;
  let detected = 0;
  let accounted = 0;
  const files = inventory.files.map((disk) => {
    const file = path.join(context.directory, disk.relativePath);
    const row = byPath.get(file);
    byPath.delete(file);
    if (disk.present) {
      detected += 1;
      if (row?.visible) accounted += 1;
    }
    return classify(context, disk, row, byIssue.get(file), undefined, pending && (!scopedScanFile || scopedScanFile === file));
  });
  for (const row of byPath.values()) {
    const relative = relativeWithin(context.directory, row.path);
    if (!relative) continue;
    let parent = path.dirname(relative);
    while (parent !== '.' && !directoryFailures.has(parent) && !links.has(parent)) parent = path.dirname(parent);
    files.push(links.has(parent)
      ? classify(context, { relativePath: relative, size: null, mtime: null, present: false, issue: { code: 'symlink' } }, row, undefined, undefined, pending)
      : classify(context, undefined, row, undefined, directoryFailures.get(parent === '.' ? '' : parent), pending));

  }

  const search = String(query.q ?? '').slice(0, 250).trim().toLowerCase();
  const matched = files.filter((file) =>
    (query.tab !== 'library' || file.inLibrary) &&
    (query.tab !== 'outside' || !file.inLibrary) &&
    (!search || file.name.toLowerCase().includes(search)) &&
    (query.extension === undefined || file.extension === query.extension) &&
    (!query.status || file.status === query.status));
  const pageSize = 40;
  const page = Math.max(1, Math.min(Math.ceil(matched.length / pageSize), Number.parseInt(String(query.page ?? '1'), 10) || 1));
  const displayed = records.filter((row) => row.visible).length;
  const scanErrors = issues.filter((issue) => issue.directory)
    .flatMap((issue) => {
      const relativePath = relativeWithin(context.directory, issue.path);
      return relativePath === null ? [] : [{ relativePath, detail: issue.detail }];
    });
  const directoryErrors = [...inventory.directories, ...scanErrors.filter((issue) => !directoryFailures.has(issue.relativePath))];
  return {
    title: context.channel.title, directory: context.directory, detected, displayed, unaccounted: detected - accounted,
    scannedAt: channelForRefresh(id)?.last_seen ?? null, running,
    scanError: scopedScanChannel === context.channel.folder ? scanState.error : null,
    directories: directoryErrors.slice(0, 40), directoryErrorCount: directoryErrors.length,
    extensions: [...new Set(files.map((file) => file.extension))].sort(),
    items: matched.slice((page - 1) * pageSize, page * pageSize), total: matched.length, page, pageSize,
  };
}

export function rescanDiagnosticTarget(id: string, relative?: string): 'missing' | 'invalid' | 'busy' | 'accepted' {
  const context = channelContext(id);
  if (!context) return 'missing';
  if (relative !== undefined && scanExclusion(context.directory, fileInChannel(context.directory, relative))) return 'invalid';
  return startChannelScan(context.root, context.channel.folder, context.id, relative) ? 'accepted' : 'busy';
}

export async function inspectDiagnosticFile(id: string, relative: string) {
  const context = channelContext(id);
  if (!context) return null;
  const file = fileInChannel(context.directory, relative);
  if (inspecting) throw new DiagnosticsBusy();
  inspecting = true;
  try {
    const result = await inspectMedia(file, () => mediaEntry(context.root, file));
    if (!result.data) return { error: result.error, media: null, streams: [] };
    const media = mediaInfo(result.data);
    const { chapters, ...technical } = media ?? { chapters: [] };
    return {
      error: null, media: media ? { ...technical, chapterCount: chapters.length } : null,
      streams: (result.data.streams ?? []).map((stream) => ({
        type: stream.codec_type ?? null, codec: stream.codec_name ?? null, duration: stream.duration ?? null,
        width: stream.width ?? null, height: stream.height ?? null, frameRate: stream.avg_frame_rate ?? null,
      })),
    };
  } finally {
    inspecting = false;
  }
}

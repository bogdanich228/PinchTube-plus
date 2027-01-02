import { randomUUID } from 'node:crypto';
import { renameSync } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { config } from '../../config.js';
import { clearTranscodeCache, evictCache, holdCacheDir } from '../../media/cache.js';
import { chosenAccel, type Accel } from '../../media/hwaccel.js';
import { isAudioOnly, type Rendition } from '../../media/renditions.js';
import { getSettings } from '../settings/settings.service.js';
import { buildFfmpegArgs } from './ffmpeg-args.js';
import { currentHead, renditionDir, segmentCount, segmentPath, segmentReady } from './segment-store.js';
import type { TranscodeJob, TranscodeJobPlan, TranscodeLogger, TranscodeSource } from './transcode.types.js';

const LOOKAHEAD_SEGMENTS = 3;
const SEGMENT_WAIT_MS = 90_000;
const POLL_MS = 120;
const IDLE_JOB_MS = 90_000;
const MAX_WARMERS = 2;
const WARM_SEGMENTS = 3;

const jobs = new Map<string, TranscodeJob>();
// Requests waiting for a segment are the consumers that keep a running job
// useful.  The job itself remains governed by the existing idle reaper once
// the last consumer goes away.
const segmentWaiters = new Map<string, number>();
const warmers = new Map<string, ChildProcess>();
const hwBlocklist = new Set<string>();
let log: TranscodeLogger = { info: () => {}, warn: () => {}, debug: () => {} };
let startLock: Promise<unknown> = Promise.resolve();

export function setTranscodeLogger(logger: TranscodeLogger): void {
  log = logger;
}

export function accelFor(videoId: string, rendition: Rendition): Accel | null {
  return rendition.id === 'original' || rendition.id === 'original-safe' || isAudioOnly(rendition) || hwBlocklist.has(videoId) ? null : chosenAccel();
}

export function markHardwareFailed(videoId: string): void {
  hwBlocklist.add(videoId);
}

export function holdRendition(videoId: string, renditionId: string): () => void {
  return holdCacheDir(renditionDir(videoId, renditionId));
}

function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = startLock.then(task, task);
  startLock = run.catch(() => {});
  return run;
}

function cancellationError(): Error {
  const error = new Error('Segment request was cancelled');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw cancellationError();
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, milliseconds));
  if (signal.aborted) return Promise.reject(cancellationError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, milliseconds);
    const onAbort = () => finish(() => reject(cancellationError()));
    function finish(callback: () => void): void {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      callback();
    }
    function done(): void { finish(resolve); }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  throwIfAborted(signal);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => finish(() => reject(cancellationError()));
    const finish = (callback: () => void) => {
      signal.removeEventListener('abort', onAbort);
      callback();
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then((value) => finish(() => resolve(value)), (error: unknown) => finish(() => reject(error)));
  });
}

function addSegmentWaiter(key: string): void {
  segmentWaiters.set(key, (segmentWaiters.get(key) ?? 0) + 1);
}

function removeSegmentWaiter(key: string): void {
  const remaining = (segmentWaiters.get(key) ?? 1) - 1;
  if (remaining > 0) segmentWaiters.set(key, remaining);
  else segmentWaiters.delete(key);
}

function hasOtherSegmentWaiters(key: string): boolean {
  return (segmentWaiters.get(key) ?? 0) > 1;
}

function hasSegmentWaiters(key: string): boolean {
  return (segmentWaiters.get(key) ?? 0) > 0;
}

async function stopJob(job: TranscodeJob, reason: string): Promise<void> {
  if (jobs.get(job.key) === job) jobs.delete(job.key);
  job.killed = true;
  if (!job.exited) {
    try { job.proc.kill('SIGKILL'); } catch { /* already dead */ }
  }
  log.debug(`transcode: stopped ${job.key} (${reason})`);
  if (job.preview || warmers.has(job.key)) return;
  try {
    const names = await fsp.readdir(job.dir);
    await Promise.all(names.filter((name) => name.endsWith('.tmp')).map((name) => fsp.rm(path.join(job.dir, name), { force: true })));
  } catch {
    /* folder may already be gone */
  }
}

async function enforceJobLimit(): Promise<void> {
  const limit = getSettings().transcode.maxConcurrentJobs;
  while (jobs.size >= limit) {
    let oldest: TranscodeJob | null = null;
    for (const job of jobs.values()) {
      if (!hasSegmentWaiters(job.key) && (!oldest || job.lastAccess < oldest.lastAccess)) oldest = job;
    }
    if (!oldest) return;
    await stopJob(oldest, 'concurrency limit');
  }
}

async function startJob(source: TranscodeSource, rendition: Rendition, startSegment: number, segmentSeconds: number,
  preview?: TranscodeJobPlan['preview']): Promise<TranscodeJob> {
  const key = `${source.id}/${rendition.id}`;
  const dir = renditionDir(source.id, rendition.id);
  const release = holdCacheDir(dir);
  try {
    await fsp.mkdir(dir, { recursive: true });
    if (!preview) await enforceJobLimit();
    if (preview && !hasSegmentWaiters(key)) throw cancellationError();
    const accel = source.transport?.complete ? null : accelFor(source.id, rendition);
    const plan: TranscodeJobPlan = {
      ...(preview ? { preview } : {}),
      key, videoId: source.id, renditionId: rendition.id, dir, startSegment,
      usedHw: accel !== null, encoder: accel ? accel.kind : 'software', source, rendition, segmentSeconds,
    };
    log.debug(`transcode: ${key} from segment ${startSegment} (${accel ? accel.kind : 'software'})`);
    const proc = spawn(config.ffmpeg, buildFfmpegArgs(plan, accel), { stdio: ['ignore', 'ignore', 'pipe'] });
    const job: TranscodeJob = {
      ...plan, proc, lastAccess: Date.now(), exited: false, exitCode: null, killed: false, stderr: '', startedAt: Date.now(),
    };
    proc.stderr?.on('data', (chunk: Buffer) => { job.stderr = (job.stderr + chunk.toString()).slice(-4000); });
    proc.on('error', (error) => {
      job.exited = true;
      job.exitCode = -1;
      job.stderr += String(error);
      log.warn(`transcode: failed to spawn ffmpeg for ${key}: ${error}`);
    });
    proc.once('close', release);
    proc.on('close', (code) => {
      job.exited = true;
      job.exitCode = code;
      if (jobs.get(key) === job) jobs.delete(key);
      if (preview) {
        try {
          if (!job.killed && code === 0) renameSync(preview.temporary, preview.file);
        } catch (error) {
          log.warn(`transcode: cannot publish ${key}: ${error}`);
        } finally {
          void fsp.rm(preview.temporary, { force: true }).catch(() => {});
        }
      } else if (source.transport?.complete && !job.killed && code === 0) {
        try {
          renameSync(path.join(dir, 'ffmpeg.m3u8'), path.join(dir, 'ready.m3u8'));
        } catch (error) {
          log.warn(`transcode: cannot publish ${key}: ${error}`);
        }
      }
      const producedNothing = currentHead(dir, startSegment) < startSegment;
      if (!job.killed && code !== 0) {
        log.warn(`transcode: ${key} exited with code ${code}: ${job.stderr.trim().split('\n').pop() ?? ''}`);
        if (job.usedHw && producedNothing) {
          log.warn(`transcode: disabling hardware encoding for video ${source.id}, retrying in software`);
          markHardwareFailed(source.id);
          void oneAtATime(() => startJob(source, rendition, startSegment, segmentSeconds)).catch((error: unknown) => {
            log.warn(`transcode: software retry for ${key} could not start: ${error instanceof Error ? error.message : String(error)}`);
          });
          return;
        }
      }
      void evictCache().catch((error: unknown) => {
        log.warn(`transcode: cache eviction after ${key} failed: ${error instanceof Error ? error.message : String(error)}`);
      });
    });
    jobs.set(key, job);
    return job;
  } catch (error) {
    release();
    throw error;
  }
}

// Keep clip jobs and cache entries separate from full-length playback.
// Each producer owns its temporary file, including during rapid re-entry.
export async function ensurePreview(source: TranscodeSource, rendition: Rendition, signal: AbortSignal): Promise<string> {
  const key = `${source.id}/${rendition.id}`;
  const file = path.join(renditionDir(source.id, rendition.id), 'preview.mp4');
  const deadline = Date.now() + SEGMENT_WAIT_MS;
  addSegmentWaiter(key);
  try {
    while (Date.now() < deadline) {
      throwIfAborted(signal);
      const job = await withAbort(oneAtATime(async () => {
        throwIfAborted(signal);
        const running = jobs.get(key);
        if (running) return running;
        try { await fsp.access(file); return null; } catch { /* cold cache */ }
        throwIfAborted(signal);
        await enforceJobLimit();
        throwIfAborted(signal);
        if (jobs.size >= getSettings().transcode.maxConcurrentJobs) return undefined;
        return startJob(source, rendition, 0, getSettings().transcode.segmentSeconds, {
          file, temporary: `${file}.${randomUUID()}.tmp`, seconds: 6,
        });
      }), signal);
      if (job === null) return file;
      if (job) {
        while (!job.exited && !job.killed && Date.now() < deadline) {
          job.lastAccess = Date.now();
          await delay(POLL_MS, signal);
        }
        await fsp.access(file);
        return file;
      }
      await delay(POLL_MS, signal);
    }
    throw new Error('Timed out waiting for preview');
  } finally {
    removeSegmentWaiter(key);
    const job = jobs.get(key);
    if (job?.preview && !hasSegmentWaiters(key)) await stopJob(job, 'no preview viewers');
  }
}

// Publish only completed VOD playlists. A cancelled remux may leave valid
// individual files but its segment boundaries are not yet known to the player.
export async function ensurePlaylist(source: TranscodeSource, rendition: Rendition, signal?: AbortSignal): Promise<string> {
  const key = `${source.id}/${rendition.id}`;
  const file = path.join(renditionDir(source.id, rendition.id), 'ready.m3u8');
  const release = holdRendition(source.id, rendition.id);
  addSegmentWaiter(key);
  try {
    const job = await oneAtATime(async () => {
      throwIfAborted(signal);
      try { await fsp.access(file); return null; } catch { /* cold cache */ }
      return jobs.get(key) ?? startJob(source, rendition, 0, getSettings().transcode.segmentSeconds);
    });
    while (job && !job.exited && !job.killed) {
      job.lastAccess = Date.now();
      await delay(250, signal);
    }
    const playlist = await fsp.readFile(file, 'utf8');
    if (!playlist.includes('#EXTINF:') || !playlist.includes('#EXT-X-ENDLIST')) throw new Error('Incomplete TS playlist');
    return playlist;
  } finally {
    removeSegmentWaiter(key);
    release();
  }
}

export async function ensureSegment(source: TranscodeSource, rendition: Rendition, index: number, signal?: AbortSignal): Promise<string> {
  throwIfAborted(signal);
  const segmentSeconds = getSettings().transcode.segmentSeconds;
  const key = `${source.id}/${rendition.id}`;
  const dir = renditionDir(source.id, rendition.id);
  const file = segmentPath(dir, index);
  if (source.transport?.complete) {
    try {
      await fsp.access(path.join(dir, 'ready.m3u8'));
    } catch {
      // The cache may have been evicted while playback was paused.
      await ensurePlaylist(source, rendition, signal);
    }
    await fsp.access(file);
    return file;
  }
  if (segmentReady(dir, index)) {
    const live = jobs.get(key);
    if (live) live.lastAccess = Date.now();
    return file;
  }
  addSegmentWaiter(key);
  try {
    const job = await withAbort(oneAtATime(async () => {
      throwIfAborted(signal);
      if (segmentReady(dir, index)) return null;
      let current = jobs.get(key);
      if (current && !current.exited) {
        const head = currentHead(dir, current.startSegment);
        const reachable = index >= current.startSegment && index <= head + LOOKAHEAD_SEGMENTS + 1;
        if (!reachable && !hasOtherSegmentWaiters(key)) {
          await stopJob(current, 'seek');
          current = undefined;
        }
      } else {
        current = undefined;
      }
      return current ?? (await startJob(source, rendition, index, segmentSeconds));
    }), signal);
    if (job) job.lastAccess = Date.now();
    const deadline = Date.now() + SEGMENT_WAIT_MS;
    while (Date.now() < deadline) {
      throwIfAborted(signal);
      if (segmentReady(dir, index)) {
        const current = jobs.get(key);
        if (current) current.lastAccess = Date.now();
        return file;
      }
      const live = jobs.get(key);
      if (!live) {
        await delay(400, signal);
        if (segmentReady(dir, index)) return file;
        throw new Error(`Transcode for segment ${index} of ${key} ended before producing it`);
      }
      live.lastAccess = Date.now();
      await delay(POLL_MS, signal);
    }
    throw new Error(`Timed out waiting for segment ${index} of ${key}`);
  } finally {
    removeSegmentWaiter(key);
  }
}

function stopWarmers(): void {
  for (const proc of warmers.values()) {
    try { proc.kill('SIGKILL'); } catch { /* already gone */ }
  }
  warmers.clear();
}

export async function warmSegments(source: TranscodeSource, rendition: Rendition, index: number): Promise<void> {
  const segmentSeconds = getSettings().transcode.segmentSeconds;
  if (source.transport?.complete) return;
  const total = segmentCount(source.duration, segmentSeconds);
  if (index < 0 || index >= total) return;
  const last = Math.min(total - 1, index + WARM_SEGMENTS - 1);
  const key = `${source.id}/${rendition.id}`;
  const dir = renditionDir(source.id, rendition.id);
  await oneAtATime(async () => {
    let missing = false;
    for (let segment = index; segment <= last; segment++) if (!segmentReady(dir, segment)) missing = true;
    if (!missing || warmers.has(key) || warmers.size >= MAX_WARMERS) return;
    const live = jobs.get(key);
    if (live && !live.exited) {
      const head = currentHead(dir, live.startSegment);
      if (index >= live.startSegment && index <= head + LOOKAHEAD_SEGMENTS + 1) return;
    }
    const release = holdCacheDir(dir);
    try {
      await fsp.mkdir(dir, { recursive: true });
      const accel = accelFor(source.id, rendition);
      const plan: TranscodeJobPlan = {
        key, videoId: source.id, renditionId: rendition.id, dir, startSegment: index,
        usedHw: accel !== null, encoder: accel ? accel.kind : 'software', source, rendition, segmentSeconds,
      };
      const proc = spawn(config.ffmpeg, buildFfmpegArgs(plan, accel, (last - index + 1) * segmentSeconds), {
        stdio: ['ignore', 'ignore', 'ignore'],
      });
      warmers.set(key, proc);
      const done = () => { if (warmers.get(key) === proc) warmers.delete(key); };
      proc.on('error', done);
      proc.once('close', release);
      proc.on('close', done);
      log.debug(`transcode: warming ${key} segments ${index}-${last}`);
    } catch (error) {
      release();
      throw error;
    }
  });
}

export function reapIdleJobs(): void {
  const now = Date.now();
  for (const job of Array.from(jobs.values())) {
    if (now - job.lastAccess > IDLE_JOB_MS) void stopJob(job, 'idle');
  }
  void evictCache().catch((error: unknown) => {
    log.warn(`transcode: idle cache eviction failed: ${error instanceof Error ? error.message : String(error)}`);
  });
}

export async function shutdownTranscoder(): Promise<void> {
  stopWarmers();
  await Promise.all(Array.from(jobs.values(), (job) => stopJob(job, 'shutdown')));
}

export function activeJobs(): { video: string; rendition: string; startSegment: number; hardware: boolean }[] {
  return Array.from(jobs.values(), (job) => ({ video: job.videoId, rendition: job.renditionId, startSegment: job.startSegment, hardware: job.usedHw }));
}

export function encodeStatus(videoId: string, renditionId: string): { running: boolean; encoder: string | null; speed: number | null } {
  const job = jobs.get(`${videoId}/${renditionId}`);
  if (!job || job.exited) return { running: false, encoder: null, speed: null };
  const made = currentHead(job.dir, job.startSegment) - job.startSegment + 1;
  const elapsed = (Date.now() - job.startedAt) / 1000;
  const speed = elapsed >= 2 && made > 0 ? (made * job.segmentSeconds) / elapsed : null;
  return { running: true, encoder: job.encoder, speed };
}

export async function resetTranscodes(): Promise<void> {
  await oneAtATime(async () => {
    stopWarmers();
    await Promise.all(Array.from(jobs.values(), (job) => stopJob(job, 'cache cleared')));
    await clearTranscodeCache();
  });
}

/*
 * poster.ts — makes a thumbnail for a video that came without one.
 *
 * Takes a single frame from about a quarter of the way into the video with
 * ffmpeg and saves it in the image cache, so it is only ever made once per
 * version of the file. routes/images.ts uses it when a video has no
 * thumbnail file of its own; images.ts then resizes it like any other artwork.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { config, paths } from '../config.js';

/** One queued or running ffmpeg run per video version. */
const inflight = new Map<string, Promise<void>>();
const failed = new Set<string>();
const queue: (() => void)[] = [];
const MAX_CONCURRENT_POSTERS = 2;
let active = 0;

export type PosterState =
  | { state: 'ready'; source: string }
  | { state: 'pending' }
  | { state: 'failed' };

function runNext(): void {
  while (active < MAX_CONCURRENT_POSTERS && queue.length > 0) {
    const task = queue.shift();
    if (!task) return;
    active += 1;
    task();
  }
}

function enqueue(task: () => Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    queue.push(() => {
      void task().then(resolve, reject).finally(() => {
        active -= 1;
        runNext();
      });
    });
    runNext();
  });
}

/** Runs ffmpeg, giving up after 45 seconds. */
function run(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(config.ffmpeg, args, { timeout: 45_000 }, (err) => (err ? reject(err) : resolve()));
  });
}

/**
 * Grabs a single frame to stand in for a missing thumbnail. Seeking before the
 * input means ffmpeg jumps straight to the keyframe instead of decoding from the
 * start, so this costs a few hundred milliseconds even on a long video.
 */
export async function posterStateForVideo(
  videoId: string,
  videoPath: string,
  duration: number | null,
  mtime: number | null,
  waitForFrame = false,
): Promise<PosterState> {
  // The file's modification time is in the name, so a replaced video gets a new frame.
  const target = path.join(paths.imageCache, `frame-${videoId}-${mtime ?? 0}.jpg`);

  // Already made?
  try {
    await fsp.access(target, fs.constants.R_OK);
    return { state: 'ready', source: target };
  } catch {
    /* needs generating */
  }

  // A bad or unsupported file must not make every image poll schedule ffmpeg again.
  if (failed.has(target)) return { state: 'failed' };

  // Being made (or waiting for a queue slot) for another request? Do not add it twice.
  let completion = inflight.get(target);
  if (!completion) {
    completion = enqueue(async () => {
      // A quarter of the way in avoids intros and black opening frames.
      const seek =
        duration && duration > 40 ? Math.min(duration * 0.25, 300) : Math.max(1, (duration ?? 12) / 3);
      const tmp = `${target}.${process.pid}.tmp.jpg`;

      // Publish the finished frame atomically, preserving any existing preview.
      try {
        await run([
          '-hide_banner',
          '-loglevel', 'error',
          '-nostdin',
          '-ss', String(Math.round(seek)),
          '-i', videoPath,
          '-frames:v', '1',
          '-vf', "scale='min(960,iw)':-2",
          '-q:v', '4',
          '-y', tmp,
        ]);
        await fsp.link(tmp, target);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') failed.add(target);
      } finally {
        await fsp.rm(tmp, { force: true }).catch(() => {});
        inflight.delete(target);
      }
    });
    inflight.set(target, completion);
  }
  if (waitForFrame) {
    await completion;
    return failed.has(target) ? { state: 'failed' } : { state: 'ready', source: target };
  }
  return { state: 'pending' };
}

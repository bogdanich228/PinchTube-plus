import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../../config.js';

export function renditionDir(videoId: string, renditionId: string): string {
  return path.join(paths.transcodeCache, videoId, renditionId);
}

export function segmentName(index: number): string {
  return 'seg-' + String(index).padStart(5, '0') + '.ts';
}

export function segmentPath(dir: string, index: number): string {
  return path.join(dir, segmentName(index));
}

export function segmentCount(duration: number, segmentSeconds: number): number {
  return Math.max(1, Math.ceil(duration / segmentSeconds));
}

export function segmentReady(dir: string, index: number): boolean {
  try {
    fs.accessSync(segmentPath(dir, index), fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export function currentHead(dir: string, startSegment: number): number {
  let head = startSegment - 1;
  for (let index = startSegment; index < startSegment + 5000; index++) {
    if (!segmentReady(dir, index)) break;
    head = index;
  }
  return head;
}

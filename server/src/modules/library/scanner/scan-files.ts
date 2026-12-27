import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { GroupedVideoFiles } from './scan.types.js';

export const VIDEO_EXT = new Set(['.mp4', '.mkv', '.webm', '.m4v', '.mov', '.avi', '.ts', '.mts', '.m2ts', '.m2t', '.mpegts', '.trp', '.flv']);
const SUBTITLE_EXT = new Set(['.srt', '.vtt']);
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const PARTIAL_MARKERS = ['.temp', '.part', '.tmp', '.download', '.crdownload', '.ytdl'];

export function isPartialDownload(name: string): boolean {
  const lower = name.toLowerCase();
  if (PARTIAL_MARKERS.some((marker) => lower.endsWith(marker))) return true;
  const ext = path.extname(lower);
  const stem = lower.slice(0, lower.length - ext.length);
  return PARTIAL_MARKERS.some((marker) => stem.endsWith(marker));
}

export async function findImage(dir: string, names: string[]): Promise<string | null> {
  for (const name of names) {
    for (const ext of IMAGE_EXT) {
      const candidate = path.join(dir, name + ext);
      try {
        const stat = await fsp.lstat(candidate);
        if (stat.isFile()) return candidate;
      } catch {
        /* keep looking */
      }
    }
  }
  return null;
}

export async function pool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index++];
      await worker(item);
    }
  });
  const outcomes = await Promise.allSettled(runners);
  for (const outcome of outcomes) {
    if (outcome.status === 'rejected') throw outcome.reason;
  }
}

export function groupVideoFiles(dir: string, files: fs.Dirent[]): { base: string; group: GroupedVideoFiles }[] {
  const groups = new Map<string, Omit<GroupedVideoFiles, 'video'>>();
  const videos: { base: string; video: string }[] = [];
  const groupFor = (base: string) => {
    let group = groups.get(base);
    if (!group) {
      group = { subtitles: [] };
      groups.set(base, group);
    }
    return group;
  };

  for (const entry of files) {
    const name = entry.name;
    if (isPartialDownload(name)) continue;
    const ext = path.extname(name).toLowerCase();
    const stem = name.slice(0, name.length - ext.length);
    const absolute = path.join(dir, name);
    if (VIDEO_EXT.has(ext)) {
      videos.push({ base: stem, video: absolute });
    } else if (ext === '.nfo') {
      groupFor(stem).nfo = absolute;
    } else if (IMAGE_EXT.includes(ext)) {
      if (stem.endsWith('-thumb')) groupFor(stem.slice(0, stem.length - 6)).thumb = absolute;
      else {
        const group = groupFor(stem);
        if (!group.thumb) group.thumb = absolute;
      }
    } else if (SUBTITLE_EXT.has(ext)) {
      const dot = stem.lastIndexOf('.');
      const hasLang = dot > 0 && stem.length - dot <= 8;
      const base = hasLang ? stem.slice(0, dot) : stem;
      const lang = hasLang ? stem.slice(dot + 1) : 'und';
      groupFor(base).subtitles.push({ file: absolute, lang, ext: ext.slice(1) });
    }
  }

  return videos.map(({ base, video }) => ({ base, group: { ...groupFor(base), video } }));
}

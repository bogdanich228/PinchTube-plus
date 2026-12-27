import fsp from 'node:fs/promises';
import path from 'node:path';

export const MAX_SCAN_DEPTH = 4;

export function relativeWithin(root: string, target: string): string | null {
  const relative = path.relative(root, target);
  return relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) ? null : relative;
}

export class UnsafeMediaPath extends Error {}

export function channelDirectory(root: string, folder: string): string {
  if (!folder || folder.startsWith('.') || folder !== path.basename(folder) || folder.includes('\0')) {
    throw new UnsafeMediaPath('Invalid channel folder');
  }
  return path.join(root, folder);
}

export function fileInChannel(channel: string, relative: string): string {
  const parts = relative.split(path.sep);
  if (parts.some((part) => !part || part === '.' || part === '..' || part.includes('\0'))) {
    throw new UnsafeMediaPath('Invalid relative media path');
  }
  return path.join(channel, relative);
}

/** The configured root may be a mount or symlink. Entries below it may not be symlinks. */
export async function mediaEntry(root: string, target: string) {
  const relative = relativeWithin(root, target);
  if (!relative) throw new UnsafeMediaPath('Invalid media path');
  let current = root;
  const parts = relative.split(path.sep);
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part);
    const stat = await fsp.lstat(current);
    if (!stat.isDirectory()) throw new UnsafeMediaPath('Media path contains a symlink or non-directory entry');
  }
  const stat = await fsp.lstat(target);
  if (stat.isSymbolicLink()) throw new UnsafeMediaPath('Symbolic links are excluded');
  if (await fsp.realpath(target) !== path.join(await fsp.realpath(root), relative)) {
    throw new UnsafeMediaPath('Media path resolves outside its expected location');
  }
  return stat;
}

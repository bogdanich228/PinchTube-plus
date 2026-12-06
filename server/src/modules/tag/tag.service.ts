import crypto from 'node:crypto';
import * as repository from './tag.repository.js';
import { videoScope } from '../video/video.service.js';
import type { Viewer } from '../video/video.types.js';

export const TAG_NAME_MAX = 80;
export function cleanTagName(value: unknown): string { return typeof value === 'string' ? value.trim().replace(/^#+/, '') : ''; }
export const listTags = (viewer: Viewer) => repository.list(videoScope(viewer), viewer.id);
export function findTag(viewer: Viewer, id: string) { return listTags(viewer).find((tag) => tag.id === id); }
export function createTag(name: string): { id: string; name: string; videoCount: number } | 'duplicate' {
  const tag = { id: crypto.randomUUID(), name, videoCount: 0 };
  try { repository.create(tag.id, tag.name, Date.now()); return tag; } catch { return 'duplicate'; }
}
export const deleteTag = repository.remove;

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from '../../config.js';
import { BadImageError, saveChannelImage } from '../../media/images.js';
import * as repository from './people.repository.js';
import type { PersonKind } from './people.repository.js';
import { videoScope } from '../video/video.service.js';
import type { Viewer } from '../video/video.types.js';

export type { PersonKind } from './people.repository.js';
export interface PersonDto { id: string; name: string; imageVersion: number; videoCount: number; description?: string | null; bannerVersion?: number; }
const imageDirectory = (kind: PersonKind) => kind === 'actor' ? paths.actorImages : paths.producerImages;
export const listPeople = (viewer: Viewer, kind: PersonKind): PersonDto[] => repository.list(kind, videoScope(viewer), viewer.id);
export const findPerson = (viewer: Viewer, kind: PersonKind, id: string): PersonDto | undefined => listPeople(viewer, kind).find((person) => person.id === id);
export function createPerson(kind: PersonKind, name: string, description?: string | null): PersonDto | 'duplicate' { const person = { id: crypto.randomUUID(), name, imageVersion: 0, videoCount: 0, ...(kind === 'actor' ? { description: description ?? null, bannerVersion: 0 } : {}) }; try { repository.create(kind, person.id, person.name, Date.now(), description); return person; } catch { return 'duplicate'; } }
export function renamePerson(viewer: Viewer, kind: PersonKind, id: string, name: string, description?: string | null): 'missing' | 'duplicate' | PersonDto | undefined { try { if (!repository.rename(kind, id, name, description)) return 'missing'; return findPerson(viewer, kind, id); } catch { return 'duplicate'; } }
const bannerPath = (id: string) => path.join(paths.actorImages, `${id}.banner.jpg`);

export function actorBannerPath(viewer: Viewer, id: string): string | null {
  return findPerson(viewer, 'actor', id)?.bannerVersion ? bannerPath(id) : null;
}

export async function removeActorBanner(id: string): Promise<boolean> {
  if (!repository.exists('actor', id)) return false;
  await fs.rm(bannerPath(id), { force: true });
  return repository.setActorBannerVersion(id, 0);
}

export async function savePersonImage(viewer: Viewer, kind: PersonKind, id: string, body: unknown, art: 'image' | 'banner' = 'image'): Promise<'missing' | 'unsupported' | { error: string } | PersonDto | undefined> {
  if (!repository.exists(kind, id)) return 'missing';
  if (!Buffer.isBuffer(body)) return 'unsupported';
  const banner = kind === 'actor' && art === 'banner';
  const target = banner ? bannerPath(id) : path.join(imageDirectory(kind), `${id}.jpg`);
  try { await saveChannelImage(body, target, banner ? 2560 : 512); }
  catch (err) { return { error: err instanceof BadImageError ? err.message : 'Image could not be saved' }; }
  if (banner) repository.setActorBannerVersion(id, Date.now());
  else repository.touchImage(kind, id);
  return findPerson(viewer, kind, id);
}
export async function deletePerson(kind: PersonKind, id: string): Promise<boolean> {
  if (!repository.remove(kind, id)) return false;
  if (kind === 'actor') await fs.rm(bannerPath(id), { force: true });
  await fs.rm(path.join(imageDirectory(kind), `${id}.jpg`), { force: true });
  return true;
}
export function personImagePath(viewer: Viewer, kind: PersonKind, id: string): string | null { return findPerson(viewer, kind, id) ? path.join(imageDirectory(kind), `${id}.jpg`) : null; }

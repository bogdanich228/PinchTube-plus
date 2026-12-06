import fsp from 'node:fs/promises';
import {
  GLOBAL_SECTIONS,
  PERSONAL_SECTIONS,
  defaultSettings,
} from './settings.defaults.js';
import {
  clampSettings,
  mergeKnown,
  normaliseChannelRows,
  normaliseRows,
  parseJson,
  pick,
} from './settings.schema.js';
import {
  readGlobalSettings,
  readUserSettings,
  saveGlobalSettings,
  saveUserSettings,
} from './settings.repository.js';
import type { AppSettings } from './settings.types.js';

export {
  CARD_SIZES,
  GLOBAL_SECTIONS,
  HWACCEL_MODES,
  PERSONAL_SECTIONS,
  defaultSettings,
} from './settings.defaults.js';
export type { AppSettings, CardSize, ChannelRow, HomeRow, HomeRowId, HwAccelMode } from './settings.types.js';

let globalCache: AppSettings | null = null;
const userCache = new Map<number, AppSettings>();

export function getSettings(): AppSettings {
  if (globalCache) return globalCache;
  globalCache = mergeKnown(
    structuredClone(defaultSettings),
    pick(parseJson(readGlobalSettings()), GLOBAL_SECTIONS),
  );
  return globalCache;
}

export function settingsFor(userId: number): AppSettings {
  const hit = userCache.get(userId);
  if (hit) return hit;
  const merged = mergeKnown(
    structuredClone(getSettings()),
    pick(parseJson(readUserSettings(userId)), PERSONAL_SECTIONS),
  );
  clampSettings(merged);
  userCache.set(userId, merged);
  return merged;
}

export function canChangeSettings(patch: unknown, admin: boolean): boolean {
  if (admin || !patch || typeof patch !== 'object') return true;
  return !GLOBAL_SECTIONS.some((section) => section in patch);
}

export function saveSettings(userId: number, patch: unknown, admin: boolean): AppSettings {
  const allowed = pick(patch, admin ? [...GLOBAL_SECTIONS, ...PERSONAL_SECTIONS] : PERSONAL_SECTIONS);
  const next = mergeKnown(structuredClone(settingsFor(userId)), allowed);
  next.home.rows = normaliseRows((allowed as { home?: { rows?: unknown } }).home?.rows ?? next.home.rows);
  next.home.channelRows = normaliseChannelRows(
    (allowed as { home?: { channelRows?: unknown } }).home?.channelRows ?? next.home.channelRows,
  );
  clampSettings(next);

  saveUserSettings(userId, JSON.stringify(pick(next, PERSONAL_SECTIONS)));
  if (admin && GLOBAL_SECTIONS.some((section) => section in allowed)) {
    saveGlobalSettings(JSON.stringify(pick(next, GLOBAL_SECTIONS)));
    invalidateSettingsCache();
  } else {
    userCache.delete(userId);
  }
  return settingsFor(userId);
}

export interface SettingsApplicationEffects {
  applyLibrarySettings(): void;
  resetTranscodes(): Promise<void>;
  triggerScan(reason: string, full: boolean): void;
}

export async function saveAndApplySettings(
  userId: number,
  patch: unknown,
  admin: boolean,
  effects: SettingsApplicationEffects,
): Promise<AppSettings> {
  const previous = getSettings();
  const previousPath = previous.library.mediaPath;
  const previousSegment = previous.transcode.segmentSeconds;
  const next = saveSettings(userId, patch, admin);

  if (admin) {
    effects.applyLibrarySettings();
    if (next.transcode.segmentSeconds !== previousSegment) await effects.resetTranscodes();
    if (next.library.mediaPath !== previousPath) effects.triggerScan('media path changed', true);
  }
  return next;
}

export interface CacheClearEffects {
  resetTranscodes(): Promise<void>;
  clearDownloads(): Promise<void>;
  clearImageCache(): Promise<void>;
}

export async function clearSettingsCache(
  requested: unknown,
  effects: CacheClearEffects,
): Promise<'images' | 'transcode' | 'all'> {
  const which = requested === 'images' || requested === 'transcode' ? requested : 'all';
  if (which === 'transcode' || which === 'all') {
    await effects.resetTranscodes();
    await effects.clearDownloads();
  }
  if (which === 'images' || which === 'all') await effects.clearImageCache();
  return which;
}

export async function validateMediaPath(path: unknown): Promise<Record<string, unknown>> {
  const target = typeof path === 'string' && path.trim() ? path.trim() : getSettings().library.mediaPath;
  try {
    const stat = await fsp.stat(target);
    if (!stat.isDirectory()) return { ok: false, error: 'That path is not a folder' };
    const entries = await fsp.readdir(target, { withFileTypes: true });
    const folders = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'));
    return {
      ok: true,
      path: target,
      channelCount: folders.length,
      sample: folders.slice(0, 8).map((entry) => entry.name),
    };
  } catch (error: unknown) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    const message = typeof error === 'object' && error !== null && 'message' in error ? error.message : error;
    return { ok: false, error: code === 'ENOENT' ? 'That folder does not exist' : String(message) };
  }
}

export function visibleSettings(settings: AppSettings, admin: boolean): Partial<AppSettings> {
  return admin ? settings : (pick(settings, PERSONAL_SECTIONS) as Partial<AppSettings>);
}

export function forgetUserSettings(userId: number): void {
  userCache.delete(userId);
}

export function invalidateSettingsCache(): void {
  globalCache = null;
  userCache.clear();
}

import { CARD_SIZES, defaultSettings, HWACCEL_MODES } from './settings.defaults.js';
import type { AppSettings, CardSize, ChannelRow, HomeRow, HomeRowId } from './settings.types.js';

const LEGACY_CARD_SIZES: Record<string, CardSize> = {
  small: 'sm',
  medium: 'md',
  large: 'lg',
};
const ACCENT_PRESETS = ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'purple', 'pink'];

type UnknownRecord = Record<string, unknown>;

function isPlainObject(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function mergeKnown<T>(base: T, patch: unknown): T {
  if (!isPlainObject(patch) || !isPlainObject(base)) return base;
  const baseRecord = base as UnknownRecord;
  const out: UnknownRecord = { ...baseRecord };
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.prototype.hasOwnProperty.call(base, key)) continue;
    const current = baseRecord[key];
    if (isPlainObject(current)) {
      out[key] = mergeKnown(current, value);
    } else if (Array.isArray(current)) {
      if (Array.isArray(value)) out[key] = value;
    } else if (value !== undefined && value !== null && typeof value === typeof current) {
      out[key] = value;
    }
  }
  return out as T;
}

export function parseJson(raw: string | null | undefined): unknown {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function pick(source: unknown, sections: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!isPlainObject(source)) return out;
  for (const section of sections) {
    if (section in source) out[section] = source[section];
  }
  return out;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' ? value : parseInt(String(value), 10);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function colourSetting(value: unknown, fallback: string): string {
  const colour = String(value ?? '').toLowerCase();
  return ACCENT_PRESETS.includes(colour) || /^#[0-9a-f]{6}$/.test(colour) ? colour : fallback;
}

export function normaliseRows(rows: unknown): HomeRow[] {
  if (!Array.isArray(rows)) return defaultSettings.home.rows;
  const valid: HomeRowId[] = ['continue', 'recent', 'random', 'channels'];
  const seen = new Set<string>();
  const out: HomeRow[] = [];
  for (const raw of rows) {
    if (!isPlainObject(raw)) continue;
    const id = raw.id as HomeRowId;
    if (!valid.includes(id) || seen.has(id)) continue;
    seen.add(id);
    const fallback = defaultSettings.home.rows.find((row) => row.id === id)!;
    out.push({
      id,
      enabled: raw.enabled !== false,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : fallback.title,
      limit: clampInt(raw.limit, 4, 100, fallback.limit),
      videosPerChannel:
        id === 'channels'
          ? clampInt(raw.videosPerChannel, 4, 50, fallback.videosPerChannel ?? 15)
          : undefined,
    });
  }
  for (const fallback of defaultSettings.home.rows) {
    if (!seen.has(fallback.id)) out.push({ ...fallback, enabled: false });
  }
  return out;
}

export function normaliseChannelRows(rows: unknown): ChannelRow[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const out: ChannelRow[] = [];
  for (const raw of rows) {
    if (!isPlainObject(raw)) continue;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, enabled: raw.enabled !== false, pinned: raw.pinned === true });
  }
  return out;
}

export function clampSettings(settings: AppSettings): void {
  settings.library.scanIntervalMinutes = clampInt(settings.library.scanIntervalMinutes, 1, 10080, 60);
  settings.playback.watchedThreshold = Math.min(
    0.99,
    Math.max(0.5, Number(settings.playback.watchedThreshold) || 0.9),
  );
  settings.playback.resumeThresholdSeconds = clampInt(settings.playback.resumeThresholdSeconds, 0, 600, 15);
  settings.playback.seekStep = clampInt(settings.playback.seekStep, 5, 60, 10);
  settings.playback.fadeOutSeconds = clampInt(settings.playback.fadeOutSeconds, 0, 3, 0);
  settings.playback.queueAdvancePercent = clampInt(settings.playback.queueAdvancePercent, 1, 100, 80);
  if (!['always', 'threshold', 'custom', 'complete', 'never'].includes(settings.playback.queueAdvance)) {
    settings.playback.queueAdvance = 'always';
  }
  settings.playback.subtitleFontScale = clampInt(settings.playback.subtitleFontScale, 75, 300, 125);
  settings.transcode.segmentSeconds = clampInt(settings.transcode.segmentSeconds, 2, 10, 4);
  settings.transcode.cacheSizeGb = Math.min(2000, Math.max(1, Number(settings.transcode.cacheSizeGb) || 20));
  settings.transcode.maxConcurrentJobs = clampInt(settings.transcode.maxConcurrentJobs, 1, 10, 3);
  settings.ui.pageSize = clampInt(settings.ui.pageSize, 12, 200, 48);
  settings.ui.downloadsByChannel = settings.ui.downloadsByChannel === true;
  settings.ui.autoDeleteWatchedDownloads = settings.ui.autoDeleteWatchedDownloads === true;
  settings.ui.autoDeleteSince = Math.max(0, Number(settings.ui.autoDeleteSince) || 0);
  if (!['system', 'dark', 'light'].includes(settings.appearance.theme)) settings.appearance.theme = 'system';

  const size = settings.appearance.cardSize as string;
  if (LEGACY_CARD_SIZES[size]) settings.appearance.cardSize = LEGACY_CARD_SIZES[size];
  if (!CARD_SIZES.includes(settings.appearance.cardSize)) settings.appearance.cardSize = 'md';
  if (!['auto', 'grid', 'list'].includes(settings.appearance.channelLayout)) {
    settings.appearance.channelLayout = 'auto';
  }
  settings.appearance.animateMenu = settings.appearance.animateMenu !== false;
  for (const section of ['channels', 'tags', 'actors', 'producers', 'shorts'] as const) {
    settings.appearance.visibleSections[section] = settings.appearance.visibleSections[section] !== false;
  }
  settings.appearance.accent = colourSetting(settings.appearance.accent, 'red');
  settings.appearance.sponsorColor = colourSetting(settings.appearance.sponsorColor, 'green');
  settings.playback.sponsorAutoSkip = settings.playback.sponsorAutoSkip === true;
  settings.shorts.autoClassifyVertical = settings.shorts.autoClassifyVertical !== false;
  settings.shorts.autoClassifyDuration = settings.shorts.autoClassifyDuration === true;
  settings.shorts.maxDurationSeconds = clampInt(settings.shorts.maxDurationSeconds, 1, 86_400, 60);
  if (!HWACCEL_MODES.includes(settings.transcode.hwaccel)) settings.transcode.hwaccel = 'auto';
}

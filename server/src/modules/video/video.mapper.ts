import { isTransportStream } from '../../media/renditions.js';
import type { SubtitleTrack, VideoDto, VideoRow, Viewer } from './video.types.js';
import { getSettings } from '../settings/settings.service.js';

export function isShort(row: Pick<VideoRow, 'short_mode' | 'width' | 'height'> & { duration?: number | null }): boolean {
  if (row.short_mode === 'short') return true;
  if (row.short_mode === 'regular') return false;
  const shorts = getSettings().shorts;
  const vertical = shorts.autoClassifyVertical && row.width !== null && row.height !== null && row.height > row.width;
  const seconds = row.duration;
  const duration = shorts.autoClassifyDuration && typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 && seconds <= shorts.maxDurationSeconds;
  return vertical || duration;
}

const LANG_NAMES: Record<string, string> = {
  en: 'English', 'en-gb': 'English (UK)', 'en-us': 'English (US)', fr: 'French', de: 'German', es: 'Spanish',
  it: 'Italian', ja: 'Japanese', ko: 'Korean', nl: 'Dutch', pt: 'Portuguese', ru: 'Russian', zh: 'Chinese', und: 'Subtitles',
};

/** The subtitle list stored as JSON by the scanner, numbered and labelled. */
export function parseSubtitles(raw: string | null): SubtitleTrack[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry: unknown, index: number) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const value = entry as Record<string, unknown>;
    const lang = String(value.lang ?? 'und');
    return [{ index, lang, label: LANG_NAMES[lang.toLowerCase()] ?? lang.toUpperCase(), ext: String(value.ext ?? 'srt'), file: String(value.file ?? '') }];
  });
}

function parseChapters(raw: string | null | undefined): VideoDto['chapters'] {
  if (!raw) return [];
  try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

/** Maps a database row to the API DTO, hiding filesystem paths from non-admins. */
export function mapVideo(row: VideoRow, viewer?: Viewer): VideoDto {
  const position = Number(row.p_position ?? 0) || 0;
  const showPath = viewer?.isAdmin === true;
  return {
    id: row.id, title: row.title, plot: row.plot, aired: row.aired, addedAt: row.added_at, duration: row.duration,
    width: row.width, height: row.height, vcodec: row.vcodec, acodec: row.acodec, container: row.container ?? (isTransportStream(row) ? 'mpegts' : null),
    size: row.size, season: row.season, path: showPath ? row.path : '', relPath: showPath ? row.rel_path : '',
    channelId: row.channel_id, channelTitle: row.channel_title ?? '', hasThumb: Boolean(row.thumb) || Boolean(row.duration),
    subtitles: parseSubtitles(row.subtitles).map(({ index, lang, label }) => ({ index, lang, label })),
    youtubeId: row.youtube_id ?? null, sourceUrl: row.source_url ?? null, chapters: parseChapters(row.chapters),
    progress: { position, watched: Boolean(row.p_watched) }, shortMode: row.short_mode, isShort: isShort(row),
  };
}

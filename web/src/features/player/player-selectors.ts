import type { Chapter, WatchPayload } from '../../shared/api/types';

export const NARROW_QUERY = '(max-width: 639px)';

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** The chapter a moment falls in (on the already-flattened list). */
export function chapterAt(chapters: Chapter[], seconds: number): Chapter | null {
  for (const chapter of chapters) {
    if (seconds >= chapter.start && seconds < chapter.end) return chapter;
  }
  return null;
}

/** Resolves a requested quality to one this video can provide. */
export function resolveQuality(wanted: string, playback: WatchPayload['playback']): string {
  if (!wanted || wanted === 'auto') return 'auto';
  if (wanted === 'original') return playback.original.available ? 'original' : 'auto';
  if (wanted === 'audio') return playback.audioOnly?.available ? 'audio' : 'auto';

  const exact = playback.renditions.find((rendition) => rendition.id === wanted);
  if (exact) return exact.id;

  const target = parseInt(wanted, 10);
  if (!Number.isFinite(target) || playback.renditions.length === 0) return 'auto';
  let best = playback.renditions[0];
  for (const rendition of playback.renditions) {
    if (Math.abs(rendition.size - target) < Math.abs(best.size - target)) best = rendition;
  }
  return best.id;
}

/** Data saver deliberately takes priority over a queue or playlist quality. */
export function preferredQuality(
  playback: WatchPayload['playback'],
  dataSaver: boolean,
  forced: string | undefined,
): string {
  return resolveQuality((dataSaver ? playback.defaults.cellular : forced || playback.defaults.wifi) || 'auto', playback);
}

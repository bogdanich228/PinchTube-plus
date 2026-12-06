/*
 * format.ts — small helpers that turn numbers into readable text.
 *
 * Durations ("12:34"), relative times ("3 days ago"), dates, file sizes
 * ("1.2 GB"), counts ("1 video" / "5 videos") and a video's quality number.
 * Used all over the pages and components.
 */

/** Seconds as "m:ss" or "h:mm:ss"; empty for unknown. */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Reads like YouTube: "3 days ago", falling back to a real date past a year. */
export function formatRelative(ms: number | null | undefined, locale?: string): string {
  if (!ms) return '';
  const diff = Date.now() - ms;
  if (diff < 0) return formatDate(ms, locale);

  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const week = 7 * day;
  const month = 30 * day;
  const year = 365 * day;

  if (diff < hour) {
    const n = Math.max(1, Math.floor(diff / minute));
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-n, 'minute');
  }
  if (diff < day) {
    const n = Math.floor(diff / hour);
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-n, 'hour');
  }
  if (diff < week) {
    const n = Math.floor(diff / day);
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-n, 'day');
  }
  if (diff < month) {
    const n = Math.floor(diff / week);
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-n, 'week');
  }
  if (diff < year) {
    const n = Math.floor(diff / month);
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-n, 'month');
  }
  const n = Math.floor(diff / year);
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-n, 'year');
}

/** A date such as "10 Jul 2026", in the browser's own language. */
export function formatDate(ms: number | null | undefined, locale?: string): string {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** A size such as "850 MB" or "1.2 GB". */
export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

/** A video's quality number, from its shorter side as on YouTube: 1080×1920 is 1080p. */
export function shortSide(width: number | null | undefined, height: number | null | undefined): number | null {
  if (width && height) return Math.min(width, height);
  return height || null;
}

/** "1 video", "1,204 videos". */
export function formatCount(n: number, singular: string, plural = `${singular}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? singular : plural}`;
}

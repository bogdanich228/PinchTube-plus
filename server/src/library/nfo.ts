/*
 * nfo.ts — reads the .nfo metadata files that sit next to the videos.
 *
 * Downloaders such as Pinchflat write a small XML file in the Kodi/Jellyfin
 * format beside each video (title, description, upload date, YouTube id)
 * and one per channel folder (tvshow.nfo: the channel's name and
 * description). This file parses those into plain objects, coping with the
 * variations different tools produce. scanner.ts uses it while scanning.
 */

import fs from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';

// parseTagValue:false keeps everything a string — otherwise a title like "2026"
// would silently become a number.
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
});
type XmlNode = Record<string, unknown>;
function isXmlNode(value: unknown): value is XmlNode { return typeof value === 'object' && value !== null && !Array.isArray(value); }

/** The handful of named HTML codes that turn up in titles. */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};

/**
 * Some downloaders write titles with HTML codes in them, escaped once more for
 * XML ("&amp;#39;" in the file), so after the XML parser they still read
 * "Don&#39;t". One more pass turns those into the characters they stand for.
 */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/gi, (whole, code: string) => {
    if (code[0] !== '#') return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
    const point = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    const valid = point > 0 && point <= 0x10ffff && (point < 0xd800 || point > 0xdfff);
    return valid ? String.fromCodePoint(point) : whole;
  });
}

/**
 * The text of a tag, however the parser shaped it (a repeated tag becomes a
 * list, a tag with attributes an object), cleaned up; null when empty.
 */
function first(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return first(value[0]);
  if (typeof value === 'object') {
    const text = (value as XmlNode)['#text'];
    return text === undefined ? null : decodeEntities(String(text)).trim() || null;
  }
  const s = decodeEntities(String(value)).trim();
  return s || null;
}

/**
 * Kodi-style dates arrive as "2026-07-10 00:00:00Z", "2026-07-10T00:00:00Z" or
 * plain "2026-07-10". Returns epoch milliseconds, or null.
 */
export function parseNfoDate(raw: string | null): number | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;

  let normalised = value.replace(' ', 'T');
  // A bare date has no timezone; treat it as UTC midnight so ordering is stable.
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalised)) normalised += 'T00:00:00Z';

  const ms = Date.parse(normalised);
  if (Number.isFinite(ms)) return ms;

  const fallback = Date.parse(value);
  return Number.isFinite(fallback) ? fallback : null;
}

// ---- per-video .nfo ---------------------------------------------------------

/** The fields read from a video's .nfo. */
export interface VideoNfo {
  title: string | null;
  plot: string | null;
  credits: string | null;
  aired: number | null;
  showTitle: string | null;
  youtubeId: string | null;
  sourceUrl: string | null;
  season: string | null;
  episode: string | null;
  /** Undefined means this sidecar predates PinchTube's relationship mirror. */
  actorIds?: string[];
  producerIds?: string[];
  tagIds?: string[];
  /**
   * Portable counterparts to the installation-local relation ids.  They are
   * deliberately kept separate so older NFO readers can ignore them and a
   * foreign id can never be trusted without an identity check.
   */
  actorNames?: string[];
  producerNames?: string[];
  tagNames?: string[];
  /** PinchTube classification override; omitted means automatic. */
  shortMode?: 'auto' | 'short' | 'regular';
}

/** Escapes text for the small XML documents we write ourselves. */
function xml(text: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
  return text.replace(/[&<>"']/g, (char) => entities[char]);
}

/** ISO date is both portable and understood by parseNfoDate above. */
function nfoDate(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return new Date(value).toISOString().slice(0, 10);
}

/**
 * Writes PinchTube's editable video sidecar atomically.  We deliberately use
 * a small, conventional Kodi document so it remains useful outside PinchTube.
 */
export function writeVideoNfo(file: string, value: VideoNfo): void {
  const tags: [string, string | null][] = [
    ['title', value.title],
    ['plot', value.plot],
    ['credits', value.credits],
    ['aired', nfoDate(value.aired)],
    ['showtitle', value.showTitle],
    ['uniqueid', value.youtubeId],
    ['source', value.sourceUrl],
    ['season', value.season],
    ['episode', value.episode],
  ];
  const body = tags
    .filter(([, content]) => content !== null && content !== '')
    .map(([name, content]) => name === 'uniqueid'
      ? `  <uniqueid type="youtube" default="true">${xml(content!)}</uniqueid>`
      : `  <${name}>${xml(content!)}</${name}>`)
    .join('\n');
  // These ids are PinchTube's own relationships, not Kodi metadata. Keeping
  // them in the editable sidecar lets a temporarily removed video regain its
  // actors, producers and tags when it is scanned back into the library.
  const relationships: [string, string[] | undefined][] = [
    ['pinchtube-actor-id', value.actorIds],
    ['pinchtube-producer-id', value.producerIds],
    ['pinchtube-tag-id', value.tagIds],
    ['pinchtube-actor-name', value.actorNames],
    ['pinchtube-producer-name', value.producerNames],
    ['pinchtube-tag-name', value.tagNames],
  ];
  const shortMode = value.shortMode && value.shortMode !== 'auto' ? `  <pinchtube-short-mode>${value.shortMode}</pinchtube-short-mode>` : '';
  const relationshipBody = relationships
    .filter(([, ids]) => ids !== undefined)
    .flatMap(([name, ids]) => (ids ?? []).map((id) => `  <${name}>${xml(id)}</${name}>`))
    .join('\n');
  const contents = [body, relationshipBody, shortMode].filter(Boolean).join('\n');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, `<?xml version="1.0" encoding="UTF-8"?>\n<episodedetails>\n${contents}\n</episodedetails>\n`, 'utf8');
  fs.renameSync(temporary, file);
}

/** All text values from a repeated XML tag; unlike `first`, an empty tag is retained. */
function values(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap(values);
  if (typeof value === 'object') {
    const text = (value as XmlNode)['#text'];
    return text === undefined ? [] : values(text);
  }
  const text = decodeEntities(String(value)).trim();
  return text ? [text] : [];
}

/** Reads one video's .nfo; null if it is missing or not valid XML. */
export function readVideoNfo(file: string): VideoNfo | null {
  let xml: string;
  try {
    xml = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }

  let doc: unknown;
  try {
    doc = parser.parse(xml) as unknown;
  } catch {
    return null;
  }

  // Kodi-style video .nfo files use <episodedetails>, but be tolerant of other roots.
  const root =
    doc?.episodedetails ??
    doc?.movie ??
    doc?.musicvideo ??
    doc?.video ??
    (isXmlNode(doc) ? Object.values(doc).find(isXmlNode) : null);
  if (!isXmlNode(root) && !Array.isArray(root)) return null;

  const node = Array.isArray(root) ? root[0] : root;
  if (!isXmlNode(node)) return null;

  return {
    title: first(node.title),
    plot: first(node.plot) ?? first(node.outline),
    credits: first(node.credits) ?? first(node.director) ?? first(node.studio),
    aired: parseNfoDate(first(node.aired) ?? first(node.premiered) ?? first(node.dateadded)),
    showTitle: first(node.showtitle),
    youtubeId: first(node.uniqueid) ?? first(node.id),
    sourceUrl: first(node.source),
    season: first(node.season),
    episode: first(node.episode),
    actorIds: node['pinchtube-actor-id'] === undefined ? undefined : values(node['pinchtube-actor-id']),
    producerIds: node['pinchtube-producer-id'] === undefined ? undefined : values(node['pinchtube-producer-id']),
    tagIds: node['pinchtube-tag-id'] === undefined ? undefined : values(node['pinchtube-tag-id']),
    actorNames: node['pinchtube-actor-name'] === undefined ? undefined : values(node['pinchtube-actor-name']),
    producerNames: node['pinchtube-producer-name'] === undefined ? undefined : values(node['pinchtube-producer-name']),
    tagNames: node['pinchtube-tag-name'] === undefined ? undefined : values(node['pinchtube-tag-name']),
    ...(node['pinchtube-short-mode'] === undefined ? {} : { shortMode: first(node['pinchtube-short-mode']) === 'short' ? 'short' as const : first(node['pinchtube-short-mode']) === 'regular' ? 'regular' as const : 'auto' as const }),
  };
}

// ---- per-channel tvshow.nfo -------------------------------------------------

/** The fields read from a channel's tvshow.nfo. */
export interface ChannelNfo {
  title: string | null;
  plot: string | null;
  youtubeId: string | null;
}

/** Reads a channel folder's tvshow.nfo; null if missing or unreadable. */
export function readChannelNfo(file: string): ChannelNfo | null {
  let xml: string;
  try {
    xml = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }

  let doc: unknown;
  try {
    doc = parser.parse(xml) as unknown;
  } catch {
    return null;
  }

  const root = isXmlNode(doc) ? (doc.tvshow ?? doc.show ?? Object.values(doc).find(isXmlNode)) : null;
  if (!isXmlNode(root) && !Array.isArray(root)) return null;
  const node = Array.isArray(root) ? root[0] : root;
  if (!isXmlNode(node)) return null;

  return {
    title: first(node.title),
    plot: first(node.plot) ?? first(node.outline),
    youtubeId: first(node.uniqueid) ?? first(node.id),
  };
}

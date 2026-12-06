import { channelScope } from '../video/video.service.js';
import type { Viewer } from '../video/video.types.js';
import * as repository from './library.repository.js';
export const CODEC_ORDER = ['h264', 'vp9', 'av1', 'hevc', 'other'] as const;
export type CodecKey = (typeof CODEC_ORDER)[number];
export const CODEC_LABELS: Record<CodecKey, string> = { h264: 'H.264', vp9: 'VP9', av1: 'AV1', hevc: 'HEVC', other: 'Other' };
export interface SizeSegment { codec: CodecKey; bytes: number; videos: number; }
export interface ChannelSize { id: string; title: string; bytes: number; videos: number; segments: SizeSegment[]; }
export interface SizeBreakdown { totalBytes: number; totalVideos: number; channels: ChannelSize[]; codecs: (SizeSegment & { label: string })[]; }
function codecKey(raw: string | null): CodecKey { const value = (raw ?? '').toLowerCase(); if (value === 'h264' || value === 'avc' || value === 'avc1') return 'h264'; if (value === 'vp9' || value === 'vp09') return 'vp9'; if (value === 'av1' || value === 'av01') return 'av1'; if (value === 'hevc' || value === 'h265' || value === 'hvc1') return 'hevc'; return 'other'; }
export function sizeBreakdown(): SizeBreakdown {
  const channels = new Map<string, ChannelSize & { byCodec: Map<CodecKey, SizeSegment> }>(); const codecs = new Map<CodecKey, SizeSegment>(); let totalBytes = 0; let totalVideos = 0;
  for (const row of repository.sizeRows()) { if (!row.videos) continue; const codec = codecKey(row.vcodec); const bytes = Number(row.bytes) || 0; const videos = Number(row.videos) || 0; let channel = channels.get(row.channel_id); if (!channel) { channel = { id: row.channel_id, title: row.channel_title, bytes: 0, videos: 0, segments: [], byCodec: new Map() }; channels.set(row.channel_id, channel); } channel.bytes += bytes; channel.videos += videos; const seg = channel.byCodec.get(codec) ?? { codec, bytes: 0, videos: 0 }; seg.bytes += bytes; seg.videos += videos; channel.byCodec.set(codec, seg); const total = codecs.get(codec) ?? { codec, bytes: 0, videos: 0 }; total.bytes += bytes; total.videos += videos; codecs.set(codec, total); totalBytes += bytes; totalVideos += videos; }
  const channelList: ChannelSize[] = Array.from(channels.values()).map(({ byCodec, ...channel }) => ({ ...channel, segments: CODEC_ORDER.map((codec) => byCodec.get(codec)).filter((seg): seg is SizeSegment => Boolean(seg && seg.bytes > 0)) })).filter((channel) => channel.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  return { totalBytes, totalVideos, channels: channelList, codecs: CODEC_ORDER.map((codec) => codecs.get(codec)).filter((seg): seg is SizeSegment => Boolean(seg && seg.bytes > 0)).map((seg) => ({ ...seg, label: CODEC_LABELS[seg.codec] })) };
}
export function libraryStats(viewer: Viewer): { videos: number; channels: number; watched: number; totalBytes: number } { const row = repository.statsRow(channelScope(viewer), channelScope(viewer, 'c.id'), viewer.id); return { videos: Number(row.videos) || 0, channels: Number(row.channels) || 0, watched: Number(row.watched) || 0, totalBytes: Number(row.total_bytes) || 0 }; }

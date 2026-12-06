import * as repository from './catalog.repository.js';
import type { CatalogChannelRow } from './catalog.repository.js';
import { channelScope } from '../video/video.service.js';
import type { Viewer } from '../video/video.types.js';
export interface ChannelDto { id: string; title: string; plot: string | null; videoCount: number; latestAired: number | null; unwatchedCount: number; hasPoster: boolean; hasBanner: boolean; hasFanart: boolean; artVersion: number; }
function mapChannel(row: CatalogChannelRow): ChannelDto { return { id: row.id, title: row.title, plot: row.plot ?? null, videoCount: Number(row.video_count) || 0, latestAired: row.latest_aired ?? null, unwatchedCount: Number(row.unwatched_count) || 0, hasPoster: Boolean(row.poster), hasBanner: Boolean(row.banner), hasFanart: Boolean(row.fanart), artVersion: Number(row.art_version) || 0 }; }
export function listChannels(viewer: Viewer, order: 'name' | 'recent' = 'name'): ChannelDto[] { return repository.channelRows(channelScope(viewer, 'c.id'), viewer.id, order).map(mapChannel); }
export function getChannel(viewer: Viewer, id: string): ChannelDto | undefined { const row = repository.channelRow(channelScope(viewer, 'c.id'), viewer.id, id); return row ? mapChannel(row) : undefined; }
export const allChannelNames = repository.allChannelNames;
export const channelArtwork = repository.artwork;

import { getSettings } from '../settings/settings.service.js';
import { infoNfoPath, readInfoNfo, refreshVideoMetadata } from '../library/scanner/scan-runner.js';
import { writeVideoNfo } from '../../library/nfo.js';
import { actorsForVideo, getVideo, mapVideo, producersForVideo, tagsForVideo } from './video.service.js';
import * as repository from './video.repository.js';
import type { Viewer } from './video.types.js';

const MAX_TITLE_LENGTH = 200;
const MAX_PLOT_LENGTH = 20_000;
export interface VideoMetadataBody { title?: unknown; plot?: unknown; aired?: unknown; youtubeId?: unknown; sourceUrl?: unknown; actorIds?: unknown; producerIds?: unknown; tagIds?: unknown; shortMode?: unknown; }
export type VideoMetadataResult = { error: string } | { video: ReturnType<typeof mapVideo>; actors: ReturnType<typeof actorsForVideo>; producers: ReturnType<typeof producersForVideo>; tags: ReturnType<typeof tagsForVideo> };

/** Updates the writable metadata mirror and its ordered actor, producer and tag relations. */
export function updateVideoMetadata(viewer: Viewer, videoId: string, body: VideoMetadataBody): VideoMetadataResult {
  const row = getVideo(viewer, videoId);
  if (!row) return { error: 'Video not found' };
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const plot = typeof body.plot === 'string' ? body.plot.trim() : '';
  const airedText = typeof body.aired === 'string' ? body.aired.trim() : '';
  const youtubeId = typeof body.youtubeId === 'string' ? body.youtubeId.trim() : '';
  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
  if (!title || title.length > MAX_TITLE_LENGTH) return { error: `The title must be 1 to ${MAX_TITLE_LENGTH} characters` };
  if (plot.length > MAX_PLOT_LENGTH) return { error: `The description can be at most ${MAX_PLOT_LENGTH} characters` };
  if (sourceUrl.length > 2_000) return { error: 'The source link can be at most 2000 characters' };
  if (sourceUrl) {
    try { const parsed = new URL(sourceUrl); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(); }
    catch { return { error: 'Use a valid http or https source link' }; }
  }
  const aired = airedText ? Date.parse(`${airedText}T00:00:00Z`) : null;
  if (airedText && !Number.isFinite(aired)) return { error: 'Use a valid release date' };
  const root = getSettings().library.mediaPath;
  let file: string;
  try { file = infoNfoPath(root, row.path); }
  catch { return { error: 'Video is outside the configured media folder' }; }
  const previous = readInfoNfo(root, row.path);
  const shortMode = body.shortMode === 'short' || body.shortMode === 'regular' || body.shortMode === 'auto' ? body.shortMode : row.short_mode;
  const actorIds = Array.isArray(body.actorIds) ? body.actorIds.filter((id): id is string => typeof id === 'string') : [];
  const uniqueActorIds = [...new Set(actorIds)].slice(0, 50);
  const producerIds = Array.isArray(body.producerIds) ? body.producerIds.filter((id): id is string => typeof id === 'string') : [];
  const uniqueProducerIds = [...new Set(producerIds)].slice(0, 50);
  const tagIds = Array.isArray(body.tagIds) ? body.tagIds.filter((id): id is string => typeof id === 'string') : [];
  const uniqueTagIds = [...new Set(tagIds)].slice(0, 50);
  if (uniqueActorIds.length && repository.knownActorIds(uniqueActorIds).length !== uniqueActorIds.length) return { error: 'One or more selected actors do not exist' };
  if (uniqueProducerIds.length && repository.knownProducerIds(uniqueProducerIds).length !== uniqueProducerIds.length) return { error: 'One or more selected producers do not exist' };
  if (uniqueTagIds.length && repository.knownTagIds(uniqueTagIds).length !== uniqueTagIds.length) return { error: 'One or more selected tags do not exist' };
  const relationNames = repository.relationNfoValues(uniqueActorIds, uniqueProducerIds, uniqueTagIds);
  writeVideoNfo(file, { title, plot: plot || null, credits: previous?.credits ?? null, aired, showTitle: previous?.showTitle ?? null, youtubeId: youtubeId || null, sourceUrl: sourceUrl || null, season: previous?.season ?? null, episode: previous?.episode ?? null, shortMode, actorIds: uniqueActorIds, producerIds: uniqueProducerIds, tagIds: uniqueTagIds, ...relationNames });
  refreshVideoMetadata(row.id);
  repository.replaceVideoRelations(row.id, uniqueActorIds, uniqueProducerIds, uniqueTagIds);
  repository.setShortMode(row.id, shortMode);
  const updated = getVideo(viewer, row.id)!;
  return { video: mapVideo(updated, viewer), actors: actorsForVideo(row.id), producers: producersForVideo(row.id), tags: tagsForVideo(row.id) };
}

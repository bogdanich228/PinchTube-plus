/*
 * routes/images.ts — the API that serves artwork.
 *
 *   GET /api/images/video/:id/thumb?w=320       a video's thumbnail
 *   GET /api/images/channel/:id/:kind?w=320     a channel's poster, banner or fanart
 * Access is checked first (you only get artwork for what you may see). The
 * image is shrunk to roughly the requested width (media/images.ts); a video
 * with no thumbnail gets a frame taken from it (media/poster.ts), and failing
 * that its channel's poster. Browsers may cache thumbnails for a week, and
 * channel art for five minutes since an administrator can replace it.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { canSeeChannelArt, canSeeVideo, getThumbnailSource } from '../modules/video/video.service.js';
import { channelArtwork } from '../modules/catalog/catalog.service.js';
import { actorBannerPath, personImagePath } from '../modules/people/people.service.js';
import { contentTypeFor, normaliseWidth, resizedImage } from '../media/images.js';
import { posterStateForVideo } from '../media/poster.js';

interface IdParams { id: string; }
interface ChannelArtworkParams extends IdParams { kind: string; }
interface WidthQuery { w?: unknown; }

/** Sends an artwork file resized to the requested width, with caching headers. */
async function sendImage(
  request: FastifyRequest,
  reply: FastifyReply,
  source: string | null,
  widthRaw: unknown,
  cacheSeconds = 604800,
): Promise<FastifyReply> {
  if (!source) return reply.code(404).send({ error: 'No artwork' });

  let served: { file: string; contentType: string };
  try {
    served = await resizedImage(source, normaliseWidth(widthRaw));
  } catch {
    return reply.code(404).send({ error: 'Artwork file is missing' });
  }

  let stat: fs.Stats;
  try {
    stat = await fsp.stat(served.file);
  } catch {
    return reply.code(404).send({ error: 'Artwork file is missing' });
  }

  // A browser that already has this version gets a quick "not modified" instead.
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  if (request.headers['if-none-match'] === etag) {
    return reply.code(304).send();
  }

  reply.header('Content-Type', served.contentType || contentTypeFor(served.file));
  reply.header('Content-Length', String(stat.size));
  reply.header('Cache-Control', `private, max-age=${cacheSeconds}`);
  reply.header('ETag', etag);
  return reply.send(fs.createReadStream(served.file));
}

export function registerImageRoutes(app: FastifyInstance): void {
  app.get<{ Params: IdParams }>('/api/images/actors/:id', async (request, reply) => {
    const { id } = request.params;
    const source = personImagePath(request.user!, 'actor', id);
    if (!source) return reply.code(404).send({ error: 'Actor not found' });
    return sendImage(request, reply, source, null, 300);
  });

  app.get<{ Params: IdParams }>('/api/images/actors/:id/banner', async (request, reply) =>
    sendImage(request, reply, actorBannerPath(request.user!, request.params.id), null, 300));

  app.get<{ Params: IdParams }>('/api/images/producers/:id', async (request, reply) => {
    const { id } = request.params;
    const source = personImagePath(request.user!, 'producer', id);
    if (!source) return reply.code(404).send({ error: 'Producer not found' });
    return sendImage(request, reply, source, null, 300);
  });

  // A video's thumbnail: its own image file, else queue a frame without making
  // the HTTP request wait for ffmpeg. The client keeps its placeholder while it polls 202.
  app.get<{ Params: IdParams; Querystring: WidthQuery }>('/api/images/video/:id/thumb', async (request, reply) => {
    const { id } = request.params;
    const row = getThumbnailSource(id);
    if (!row || !canSeeVideo(request.user!, id)) {
      return reply.code(404).send({ error: 'Video not found' });
    }

    let source = row.thumb;
    if (!source) {
      const poster = await posterStateForVideo(id, row.path, row.duration, row.mtime);
      if (poster.state === 'ready') source = poster.source;
      if (poster.state === 'pending') {
        reply.header('Cache-Control', 'private, no-store');
        return reply.code(202).send({ status: 'generating' });
      }
      if (poster.state === 'failed') {
        source = channelArtwork(row.channel_id, 'poster');
        return sendImage(request, reply.code(424), source, request.query?.w);
      }
    }
    // Last resort is the channel poster, so cards never render as empty boxes.
    if (!source) source = channelArtwork(row.channel_id, 'poster');

    return sendImage(request, reply, source, request.query?.w);
  });

  // A channel's poster, banner or fanart (background).
  app.get<{ Params: ChannelArtworkParams; Querystring: WidthQuery }>('/api/images/channel/:id/:kind', async (request, reply) => {
    const { id, kind } = request.params;
    if (kind !== 'poster' && kind !== 'banner' && kind !== 'fanart') {
      return reply.code(400).send({ error: 'Unknown artwork type' });
    }
    if (!canSeeChannelArt(request.user!, id)) return reply.code(404).send({ error: 'No artwork' });
    const source = channelArtwork(id, kind);
    return sendImage(request, reply, source, request.query?.w, 300);
  });
}

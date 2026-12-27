/*
 * routes/channels.ts — the API behind a channel's Edit button.
 *
 *   GET    /api/channels/:id/edits       which parts have been edited
 *   PUT    /api/channels/:id             change the title and/or description
 *                                        (null puts one back to the original)
 *   PUT    /api/channels/:id/art/:kind   upload a poster, banner or fanart
 *                                        (the request body is the image itself)
 *   DELETE /api/channels/:id/art/:kind   go back to the original image
 *
 * Channels are shared by everyone, so all of these are for administrators
 * only. Each one answers with the updated channel. Edits are stored by
 * lib/channel-edits.ts; nothing here writes to the media folder. Uploads are
 * decoded and re-encoded (media/images.ts), so only a plain JPEG made by the
 * server is ever kept or served. The web side is
 * web/src/features/catalog/ChannelEditDialog.tsx.
 */

import type { FastifyInstance } from 'fastify';
import { cancelPreviewGeneration, previewGeneration, startPreviewGeneration } from '../modules/video/preview-generation.service.js';
import { getChannel } from '../modules/catalog/catalog.service.js';
import {
  CHANNEL_ART_KINDS,
  artTarget,
  editSummary,
  removeChannelArt,
  saveChannelText,
  touchChannelArt,
  type ChannelArtKind,
  type ChannelEdit,
} from '../lib/channel-edits.js';
import {
  channelDiagnostics, DiagnosticsBusy, inspectDiagnosticFile, rescanDiagnosticTarget, type DiagnosticsQuery,
} from '../modules/library/index-diagnostics.service.js';
import { UnsafeMediaPath } from '../modules/library/scanner/scan-paths.js';
import { refreshChannel } from '../modules/library/scanner/scan-runner.js';
import { BadImageError, saveChannelImage } from '../media/images.js';

const MAX_TITLE_LENGTH = 200;
const MAX_PLOT_LENGTH = 20_000;
/** The largest image that can be uploaded. */
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
/** The longest side an uploaded image is kept at, by kind. */
const MAX_SIDE: Record<ChannelArtKind, number> = { poster: 1024, banner: 2560, fanart: 2560 };
interface IdParams { id: string; }
interface FileBody { relativePath?: unknown; }
interface ArtworkParams extends IdParams { kind: string; }
const CHANNEL_ART_KIND_SET: ReadonlySet<string> = new Set(CHANNEL_ART_KINDS);

function isChannelArtKind(value: string): value is ChannelArtKind {
  return CHANNEL_ART_KIND_SET.has(value);
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
}

export function registerChannelRoutes(app: FastifyInstance): void {
  // Image uploads arrive as the raw file rather than JSON.
  app.addContentTypeParser(['image/jpeg', 'image/png', 'image/webp'], { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  );

  const previewOptions = { config: { admin: true } };
  app.get('/api/channels/previews', previewOptions, async (_request, reply) =>
    reply.header('Cache-Control', 'no-store').send({ job: previewGeneration() }));
  app.post<{ Body: { channelId?: string } }>('/api/channels/previews', {
    ...previewOptions,
    schema: { body: { type: 'object', additionalProperties: false, properties: { channelId: { type: 'string', minLength: 1 } } } },
  }, async (request, reply) => {
    const channelId = request.body.channelId ?? null;
    if (channelId && !getChannel(request.user!, channelId)) return reply.code(404).send({ error: 'Channel not found' });
    const job = startPreviewGeneration(channelId);
    if (!job) return reply.code(409).send({ error: 'Preview generation already running' });
    return reply.code(202).send({ job });
  });
  app.delete<{ Params: IdParams }>('/api/channels/previews/:id', previewOptions, async (request) => {
    cancelPreviewGeneration(request.params.id);
    return { job: previewGeneration() };
  });

  const diagnosticOptions = { config: { admin: true } };
  app.get<{ Params: IdParams; Querystring: DiagnosticsQuery }>(
    '/api/channels/:id/index-diagnostics', diagnosticOptions, async (request, reply) => {
      try {
        const data = await channelDiagnostics(request.user!, request.params.id, request.query);
        if (!data) return reply.code(404).send({ error: 'Channel not found in the configured library' });
        return reply.header('Cache-Control', 'no-store').send(data);
      } catch (error) {
        if (error instanceof DiagnosticsBusy) return reply.code(409).send({ error: 'Diagnostics are busy' });
        throw error;
      }
    },
  );

  app.post<{ Params: IdParams; Body: FileBody }>(
    '/api/channels/:id/index-diagnostics/rescan', diagnosticOptions, async (request, reply) => {
      const relative = request.body?.relativePath;
      if (relative !== undefined && (typeof relative !== 'string' || relative.length > 4096)) {
        return reply.code(400).send({ error: 'Invalid relative media path' });
      }
      try {
        const result = rescanDiagnosticTarget(request.params.id, relative);
        if (result === 'busy') return reply.code(409).send({ error: 'A scan is already running' });
        if (result === 'missing') return reply.code(404).send({ error: 'Channel not found in the configured library' });
        if (result === 'invalid') return reply.code(400).send({ error: 'File is excluded by the scanner' });
        return reply.code(202).send({ accepted: true });
      } catch (error) {
        if (error instanceof UnsafeMediaPath) return reply.code(400).send({ error: 'Invalid relative media path' });
        throw error;
      }
    },
  );

  app.post<{ Params: IdParams; Body: FileBody }>(
    '/api/channels/:id/index-diagnostics/probe', diagnosticOptions, async (request, reply) => {
      const relative = request.body?.relativePath;
      if (typeof relative !== 'string' || relative.length > 4096) {
        return reply.code(400).send({ error: 'Invalid relative media path' });
      }
      try {
        const data = await inspectDiagnosticFile(request.params.id, relative);
        if (!data) return reply.code(404).send({ error: 'Channel not found in the configured library' });
        return reply.header('Cache-Control', 'no-store').send(data);
      } catch (error) {
        if (error instanceof DiagnosticsBusy) return reply.code(409).send({ error: 'Diagnostics are busy' });
        if (error instanceof UnsafeMediaPath) return reply.code(400).send({ error: 'Invalid relative media path' });
        throw error;
      }
    },
  );

  // Which parts have been edited, so the dialog knows what can be reset.
  app.get<{ Params: IdParams }>('/api/channels/:id/edits', { config: { admin: true } }, async (request, reply) => {
    const channel = getChannel(request.user!, request.params.id);
    if (!channel) return reply.code(404).send({ error: 'Channel not found' });
    return editSummary(channel.id);
  });

  // The title and description.
  app.put<{ Params: IdParams; Body: unknown }>('/api/channels/:id', { config: { admin: true } }, async (request, reply) => {
    const channel = getChannel(request.user!, request.params.id);
    if (!channel) return reply.code(404).send({ error: 'Channel not found' });

    const body = parseJsonObject(request.body);
    const changes: Partial<ChannelEdit> = {};

    if (body.title === null) {
      changes.title = null;
    } else if (body.title !== undefined) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title || title.length > MAX_TITLE_LENGTH) {
        return reply.code(400).send({ error: `The name must be 1 to ${MAX_TITLE_LENGTH} characters` });
      }
      changes.title = title;
    }

    if (body.plot === null) {
      changes.plot = null;
    } else if (body.plot !== undefined) {
      if (typeof body.plot !== 'string' || body.plot.length > MAX_PLOT_LENGTH) {
        return reply.code(400).send({ error: `The description can be at most ${MAX_PLOT_LENGTH} characters` });
      }
      changes.plot = body.plot.trim();
    }

    saveChannelText(channel.id, changes);
    await refreshChannel(channel.id);
    return { channel: getChannel(request.user!, channel.id) };
  });

  // A new poster, banner or fanart.
  app.put<{ Params: ArtworkParams; Body: unknown }>(
    '/api/channels/:id/art/:kind',
    { config: { admin: true }, bodyLimit: MAX_UPLOAD_BYTES },
    async (request, reply) => {
      const { id, kind } = request.params;
      if (!isChannelArtKind(kind)) {
        return reply.code(400).send({ error: 'Unknown artwork type' });
      }
      const channel = getChannel(request.user!, id);
      if (!channel) return reply.code(404).send({ error: 'Channel not found' });
      if (!Buffer.isBuffer(request.body)) return reply.code(415).send({ error: 'Use a JPEG, PNG or WebP image' });

      try {
        await saveChannelImage(request.body, artTarget(channel.id, kind), MAX_SIDE[kind]);
      } catch (err) {
        if (err instanceof BadImageError) return reply.code(400).send({ error: err.message });
        throw err;
      }

      touchChannelArt(channel.id);
      await refreshChannel(channel.id);
      return { channel: getChannel(request.user!, channel.id) };
    },
  );

  // Back to the image in the channel's folder.
  app.delete<{ Params: ArtworkParams }>('/api/channels/:id/art/:kind', { config: { admin: true } }, async (request, reply) => {
    const { id, kind } = request.params;
    if (!isChannelArtKind(kind)) {
      return reply.code(400).send({ error: 'Unknown artwork type' });
    }
    const channel = getChannel(request.user!, id);
    if (!channel) return reply.code(404).send({ error: 'Channel not found' });

    removeChannelArt(channel.id, kind);
    await refreshChannel(channel.id);
    return { channel: getChannel(request.user!, channel.id) };
  });
}

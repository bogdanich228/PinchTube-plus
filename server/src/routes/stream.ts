/*
 * routes/stream.ts — the API that delivers video, audio and subtitles.
 *
 * Two ways to play a video:
 *   - "Original": GET /api/stream/:id/original sends the file itself,
 *     supporting byte ranges so the browser can seek and load in pieces
 *     (?download=1 saves it as a file instead).
 *   - Converted qualities, over HLS:
 *       GET  /api/stream/:id/master.m3u8              the qualities on offer
 *       GET  /api/stream/:id/:quality/index.m3u8      that quality's segment list
 *       GET  /api/stream/:id/:quality/seg-00042.ts    one segment, made on demand
 *       POST /api/stream/:id/:quality/warm            prepare segments ahead of a sponsor skip
 *       GET  /api/stream/:id/:quality/status          encoder status for "Stats for nerds"
 * Plus GET /api/stream/:id/subtitles/:n.vtt, which sends a subtitle file
 * converted to WebVTT (the only format browsers show).
 *
 * Access is checked on every request. Playlists come from media/hls.ts and
 * segments from modules/transcode; the player is web/src/features/player/Player.tsx.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { getSettings, settingsFor } from '../modules/settings/settings.service.js';
import { getVideo } from '../modules/video/video.service.js';
import { parseSubtitles } from '../modules/video/video.mapper.js';
import { downloadName, sendMediaFile } from '../lib/send-file.js';
import { allowOriginal, isTransportStream, streamRendition, renditionsFor, shortSide } from '../media/renditions.js';
import { masterPlaylist, segmentCountFor, variantPlaylist } from '../media/hls.js';
import { encodeStatus, ensurePlaylist, ensurePreview, ensureSegment, transportSource, holdRendition, warmSegments, type TranscodeSource } from '../modules/transcode/transcode.service.js';

interface StreamParams { id: string; rendition?: string; segment?: string; file?: string; }
interface StreamQuery { download?: string; }
interface WarmBody { time?: unknown; }
function errorText(error: unknown): string { return error instanceof Error ? error.message : String(error); }

/** The type to declare for each video file extension when sending the original. */
const CONTAINER_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.ts': 'video/mp2t',
  '.flv': 'video/x-flv',
};

/** Converts an .srt subtitle file to WebVTT; the two formats differ only slightly. */
function srtToVtt(input: string): string {
  const body = input
    .replace(/^﻿/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // 00:00:01,234 --> 00:00:03,456   (SRT uses a comma, WebVTT a full stop)
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${body.trim()}\n`;
}

export function registerStreamRoutes(app: FastifyInstance): void {
  // ---- direct play of the untouched file, with byte-range support ----------
  // ?download=1 saves it as a file instead (the Download button).
  app.get<{ Params: StreamParams; Querystring: StreamQuery }>('/api/stream/:id/original', async (request, reply) => {
    const { id } = request.params;
    const row = getVideo(request.user!, String(id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    if (!allowOriginal(settingsFor(request.user!.id).playback.maxQuality)) {
      return reply.code(403).send({ error: 'Original quality is disabled in settings' });
    }

    const extension = path.extname(row.path).toLowerCase();
    const contentType = isTransportStream(row) ? 'video/mp2t' : CONTAINER_TYPES[extension] ?? 'application/octet-stream';
    const saveAs = request.query?.download === '1' ? downloadName(row.title, extension.slice(1) || 'mp4') : undefined;
    return sendMediaFile(request, reply, row.path, contentType, saveAs);
  });

  app.get<{ Params: StreamParams }>('/api/stream/:id/preview.mp4', async (request, reply) => {
    const row = getVideo(request.user!, String(request.params.id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    const maxQuality = settingsFor(request.user!.id).playback.maxQuality;
    if (maxQuality === 'audio') return reply.code(403).send({ error: 'Video is disabled in settings' });
    const rendition = renditionsFor(480, maxQuality)[0];

    const controller = new AbortController();
    const abort = () => controller.abort();
    request.raw.once('aborted', abort);
    reply.raw.once('close', abort);
    try {
      const stat = await fsp.stat(row.path);
      if (controller.signal.aborted) return reply;
      const duration = row.duration ?? 0;
      const source: TranscodeSource = {
        id: `${row.id}-preview-v3-${stat.size}-${stat.mtimeMs}-${duration}`,
        path: row.path, duration, width: row.width, height: row.height,
      };
      const release = holdRendition(source.id, rendition.id);
      try {
        const file = await ensurePreview(source, rendition, controller.signal);
        if (controller.signal.aborted) return reply;
        reply.header('Cache-Control', 'private, no-cache');
        return await sendMediaFile(request, reply, file, 'video/mp4');
      } finally {
        release();
      }
    } catch (error) {
      if (controller.signal.aborted || reply.sent) return reply;
      request.log.warn(`preview ${row.id} failed: ${errorText(error)}`);
      return reply.code(503).send({ error: 'Could not prepare preview' });
    } finally {
      request.raw.removeListener('aborted', abort);
      reply.raw.removeListener('close', abort);
    }
  });

  // ---- HLS ----------------------------------------------------------------
  // The master playlist: which qualities this video can be played at, for this user.
  app.get<{ Params: StreamParams }>('/api/stream/:id/master.m3u8', async (request, reply) => {
    const { id } = request.params;
    const row = getVideo(request.user!, String(id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    if (!row.duration && !isTransportStream(row)) return reply.code(409).send({ error: 'Video duration is unknown — run a full rescan' });

    const renditions = renditionsFor(shortSide(row.width, row.height), settingsFor(request.user!.id).playback.maxQuality);
    reply.header('Content-Type', 'application/vnd.apple.mpegurl');
    reply.header('Cache-Control', 'no-cache');
    return reply.send(masterPlaylist({ width: row.width, height: row.height }, renditions));
  });

  // One quality's playlist, listing every segment of the video.
  app.get<{ Params: StreamParams }>('/api/stream/:id/:rendition/index.m3u8', async (request, reply) => {
    const { id, rendition } = request.params;
    const row = getVideo(request.user!, String(id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    const rend = streamRendition(String(rendition), isTransportStream(row), settingsFor(request.user!.id).playback.maxQuality);
    if (!rend) return reply.code(404).send({ error: 'Unknown quality' });

    reply.header('Content-Type', 'application/vnd.apple.mpegurl');
    reply.header('Cache-Control', 'no-cache');
    const seconds = getSettings().transcode.segmentSeconds;
    if (isTransportStream(row)) {
      const source = await transportSource(row, rend.id, seconds);
      if (source.transport?.complete) {
        const controller = new AbortController();
        const abort = () => controller.abort();
        reply.raw.once('close', abort);
        try {
          return reply.send(await ensurePlaylist(source, rend, controller.signal));
        } catch (error) {
          if (controller.signal.aborted) return reply;
          request.log.warn(`playlist ${row.id}/${rend.id} failed: ${errorText(error)}`);
          return reply.code(503).send({ error: 'Could not prepare playlist' });
        } finally {
          reply.raw.removeListener('close', abort);
        }
      }
    }
    if (!row.duration) return reply.code(409).send({ error: 'Video duration is unknown' });
    return reply.send(variantPlaylist(row.duration, seconds));
  });

  // One segment. Waits while the transcoder makes it if it is not ready yet.
  app.get<{ Params: StreamParams }>('/api/stream/:id/:rendition/:segment', async (request, reply) => {
    const { id, rendition, segment } = request.params;
    const match = /^seg-(\d{5,9})\.ts$/.exec(String(segment));
    if (!match) return reply.code(404).send({ error: 'Not a segment' });

    const row = getVideo(request.user!, String(id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    if (!row.duration && !isTransportStream(row)) return reply.code(409).send({ error: 'Video duration is unknown' });

    const rend = streamRendition(String(rendition), isTransportStream(row), settingsFor(request.user!.id).playback.maxQuality);
    if (!rend) return reply.code(404).send({ error: 'Unknown quality' });

    const settings = getSettings();
    const index = parseInt(match[1], 10);
    const source: TranscodeSource = isTransportStream(row)
      ? await transportSource(row, rend.id, settings.transcode.segmentSeconds)
      : { id: row.id, path: row.path, duration: row.duration ?? 0, width: row.width, height: row.height };
    if (!source.transport?.complete && index >= segmentCountFor(source.duration, settings.transcode.segmentSeconds)) {
      return reply.code(404).send({ error: 'Segment out of range' });
    }

    const release = holdRendition(source.id, rend.id);
    let streaming = false;
    const controller = new AbortController();
    const abort = () => controller.abort();
    // `aborted` covers a cancelled request before a response exists; `close`
    // covers a client that disconnects while this handler is waiting for ffmpeg.
    // Fastify owns the stream after reply.send(), so it remains responsible for
    // closing the file stream during response teardown.
    const abortOnResponseClose = () => {
      if (!reply.raw.writableEnded) abort();
    };
    request.raw.once('aborted', abort);
    reply.raw.once('close', abortOnResponseClose);
    if (request.raw.aborted || reply.raw.destroyed) abort();
    try {
      const file = await ensureSegment(source, rend, index, controller.signal);
      if (controller.signal.aborted) return reply;
      const stat = await fsp.stat(file);
      if (controller.signal.aborted) return reply;
      reply.header('Content-Type', 'video/mp2t');
      reply.header('Content-Length', String(stat.size));
      reply.header('Cache-Control', source.transport ? 'private, no-cache' : 'private, max-age=86400');
      const stream = fs.createReadStream(file);
      stream.once('close', release);
      streaming = true;
      return reply.send(stream);
    } catch (err: unknown) {
      if (controller.signal.aborted) return reply;
      request.log.warn(`segment ${index} of ${row.id}/${rend.id} failed: ${errorText(err)}`);
      return reply.code(503).send({ error: 'Could not produce that segment' });
    } finally {
      if (!streaming) release();
      request.raw.removeListener('aborted', abort);
      reply.raw.removeListener('close', abortOnResponseClose);
    }
  });

  // The player asks for this shortly before skipping a sponsor segment, so the
  // segments where playback lands are ready by the time it jumps there.
  app.post<{ Params: StreamParams; Body: WarmBody }>('/api/stream/:id/:rendition/warm', async (request, reply) => {
    const { id, rendition } = request.params;
    const body = request.body ?? {};
    const row = getVideo(request.user!, String(id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    if (!row.duration) return reply.code(409).send({ error: 'Video duration is unknown' });
    const rend = streamRendition(String(rendition), isTransportStream(row), settingsFor(request.user!.id).playback.maxQuality);
    if (!rend) return reply.code(404).send({ error: 'Unknown quality' });
    const time = Number(body.time);
    if (!Number.isFinite(time) || time < 0 || time >= row.duration) {
      return reply.code(400).send({ error: 'time must be within the video' });
    }

    const index = Math.floor(time / getSettings().transcode.segmentSeconds);
    void warmSegments(
      isTransportStream(row)
        ? await transportSource(row, rend.id, getSettings().transcode.segmentSeconds)
        : { id: row.id, path: row.path, duration: row.duration, width: row.width, height: row.height },
      rend,
      index,
    ).catch((err) => request.log.warn(`warming ${row.id}/${rend.id} failed: ${err?.message ?? err}`));
    return { ok: true };
  });

  // What the encoder is doing, for the player's "Stats for nerds" panel.
  app.get<{ Params: StreamParams }>('/api/stream/:id/:rendition/status', async (request, reply) => {
    const { id, rendition } = request.params;
    const row = getVideo(request.user!, String(id));
    if (!row) return reply.code(404).send({ error: 'Video not found' });
    const rend = streamRendition(String(rendition), isTransportStream(row), settingsFor(request.user!.id).playback.maxQuality);
    if (!rend) return reply.code(404).send({ error: 'Unknown quality' });
    reply.header('Cache-Control', 'no-store');
    const cacheId = isTransportStream(row)
      ? (await transportSource(row, rend.id, getSettings().transcode.segmentSeconds)).id : row.id;
    return encodeStatus(cacheId, rend.id);
  });

  // ---- sidecar subtitles, always served as WebVTT --------------------------
  app.get<{ Params: StreamParams }>('/api/stream/:id/subtitles/:file', async (request, reply) => {
    const params = request.params;
    const row = getVideo(request.user!, params.id);
    if (!row) return reply.code(404).send({ error: 'Video not found' });

    const tracks = parseSubtitles(row.subtitles);
    const index = parseInt(String(params.file).replace(/\.vtt$/i, ''), 10);
    const track = tracks[index];
    if (!track) return reply.code(404).send({ error: 'No such subtitle track' });

    let text: string;
    try {
      text = await fsp.readFile(track.file, 'utf8');
    } catch {
      return reply.code(404).send({ error: 'Subtitle file is missing' });
    }

    reply.header('Content-Type', 'text/vtt; charset=utf-8');
    reply.header('Cache-Control', 'private, max-age=86400');
    return reply.send(track.ext === 'vtt' ? text : srtToVtt(text));
  });
}

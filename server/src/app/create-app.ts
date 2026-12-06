/*
 * create-app.ts — builds the complete HTTP application without starting work.
 *
 * Keeping background services out of createApp() lets tests use app.inject()
 * without starting filesystem watchers, ffmpeg, timers or library scans.
 */

import path from 'node:path';
import Fastify, { LogController, type FastifyInstance, type FastifyReply } from 'fastify';
import fastifyStatic from '@fastify/static';
import { config } from '../config.js';
import { pruneSessions } from '../auth.js';
import { registerErrorHandler } from './error-handler.js';
import { configureServiceLoggers } from './lifecycle.js';
import { registerSecurity } from './security.js';
import { registerAuthRoutes } from '../routes/auth.js';
import { registerUserRoutes } from '../routes/users.js';
import { registerPlaylistRoutes } from '../routes/playlists.js';
import { registerLibraryRoutes } from '../routes/library.js';
import { registerImageRoutes } from '../routes/images.js';
import { registerStreamRoutes } from '../routes/stream.js';
import { registerSettingsRoutes } from '../routes/settings.js';
import { registerQueueRoutes } from '../routes/queue.js';
import { registerDownloadRoutes } from '../routes/downloads.js';
import { registerChannelRoutes } from '../routes/channels.js';
import { registerActorRoutes } from '../routes/actors.js';
import { registerProducerRoutes } from '../routes/producers.js';
import { registerTagRoutes } from '../routes/tags.js';

/** Creates a fully registered Fastify application without starting background services. */
export async function createApp(): Promise<FastifyInstance> {
  // Directories and schema are prepared when ../db.js is imported by auth.ts.
  pruneSessions();

  const app = Fastify({
    logger: { level: config.logLevel },
    trustProxy: config.trustProxy,
    bodyLimit: 1024 * 1024,
    // No line per request: the player fetches a segment every few seconds.
    logController: new LogController({ disableRequestLogging: true }),
  });

  configureServiceLoggers(app);
  registerErrorHandler(app);
  await registerSecurity(app);

  app.get('/api/health', { config: { public: true } }, async () => ({ ok: true }));

  registerAuthRoutes(app);
  registerUserRoutes(app);
  registerPlaylistRoutes(app);
  registerLibraryRoutes(app);
  registerImageRoutes(app);
  registerStreamRoutes(app);
  registerSettingsRoutes(app);
  registerQueueRoutes(app);
  registerDownloadRoutes(app);
  registerChannelRoutes(app);
  registerActorRoutes(app);
  registerProducerRoutes(app);
  registerTagRoutes(app);

  await app.register(fastifyStatic, {
    root: path.resolve(config.publicDir),
    prefix: '/',
    index: ['index.html'],
    // @fastify/static passes FastifyReply; index.html must not be cached.
    setHeaders(reply: FastifyReply, filePath: string) {
      const set = (value: string) =>
        reply.header('Cache-Control', value);
      if (filePath.endsWith('index.html')) {
        set('no-cache');
      } else if (/[.-][0-9a-f]{8,}\.(js|css|woff2?)$/i.test(filePath)) {
        set('public, max-age=31536000, immutable');
      }
    },
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) return reply.code(404).send({ error: 'Not found' });
    return reply.sendFile('index.html');
  });

  return app;
}

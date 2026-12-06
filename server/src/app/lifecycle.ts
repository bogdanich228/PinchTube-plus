/*
 * lifecycle.ts — background services and process shutdown for PinchTube.
 *
 * createApp() does not invoke this module's start function, so an application
 * can be exercised through Fastify's inject API without starting workers.
 */

import type { FastifyInstance } from 'fastify';
import { db } from '../db/index.js';
import { currentSetupCode, pruneSessions } from '../auth.js';
import { applyLibrarySettings, setLibraryLogger, shutdownLibrary, triggerScan } from '../library/manager.js';
import { setFfprobeLogger } from '../library/ffprobe.js';
import { needsFullRescan } from '../modules/library/scanner/scan-runner.js';
import { checkCacheFormat } from '../media/cache.js';
import { setDownloadLogger, shutdownDownloads } from '../media/downloads.js';
import { detectHardware, hardwareStatus } from '../media/hwaccel.js';
import { setTranscodeLogger, shutdownTranscoder, startReaper } from '../modules/transcode/transcode.service.js';

let dailyPrune: NodeJS.Timeout | null = null;

/** Gives background services the Fastify logger before routes can use them. */
export function configureServiceLoggers(app: FastifyInstance): void {
  setFfprobeLogger({
    warn: (msg) => app.log.warn(msg),
  });
  setLibraryLogger({
    info: (msg) => app.log.info(msg),
    warn: (msg) => app.log.warn(msg),
    error: (msg) => app.log.error(msg),
  });
  setTranscodeLogger({
    info: (msg) => app.log.info(msg),
    warn: (msg) => app.log.warn(msg),
    debug: (msg) => app.log.debug(msg),
  });
  setDownloadLogger({
    info: (msg) => app.log.info(msg),
    warn: (msg) => app.log.warn(msg),
    error: (msg) => app.log.error(msg),
  });
}

/** Starts hardware detection, cache maintenance, library scanning and session pruning. */
export async function startBackgroundServices(app: FastifyInstance): Promise<void> {
  app.log.info('Starting background services');
  app.log.info('SQLite initialization complete');
  const caps = await detectHardware();
  if (caps.error) app.log.warn(caps.error);
  app.log.info(`Transcoding: ${hardwareStatus()}`);

  if (await checkCacheFormat()) app.log.info('Cleared transcodes made by an older version');
  startReaper();
  applyLibrarySettings();

  const forceFull = needsFullRescan();
  if (forceFull) app.log.info('Scanner rules changed since the last run — doing one full rescan');
  void triggerScan('startup', forceFull);

  dailyPrune = setInterval(() => pruneSessions(), 24 * 60 * 60 * 1000);
  dailyPrune.unref?.();
}

/** Prints the first-run setup code after the server has begun listening. */
export function logSetupCode(app: FastifyInstance): void {
  const setupCode = currentSetupCode();
  if (!setupCode) return;

  console.log(
    [
      '',
      '============================================================',
      ' No accounts exist yet. Open PinchTube in a browser and enter',
      ` this setup code to create the administrator:   ${setupCode}`,
      ' (A new code is printed each time the server starts.)',
      '============================================================',
    ].join('\n'),
  );
}

/** Stops timers and background services after Fastify has stopped accepting requests. */
export async function shutdownBackgroundServices(): Promise<void> {
  if (dailyPrune) clearInterval(dailyPrune);
  dailyPrune = null;
  await shutdownLibrary();
  await shutdownTranscoder();
  shutdownDownloads();
  db.close();
}

/** Installs the SIGTERM/SIGINT shutdown flow used by the container runtime. */
export function installGracefulShutdown(app: FastifyInstance): void {
  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info(`Received ${signal}, shutting down`);
    try {
      await app.close();
      await shutdownBackgroundServices();
      app.log.info('Shutdown complete');
    } catch (err) {
      app.log.error({ err }, 'Error during shutdown');
    }
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

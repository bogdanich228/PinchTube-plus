/*
 * routes/settings.ts — the API behind the Settings page.
 *
 *   GET  /api/settings                  the user's settings, and the allowed choices
 *   PUT  /api/settings                  save changes (library/transcode: admins only)
 *   POST /api/settings/scan             start a library scan            (admin)
 *   GET  /api/settings/scan-status      how the scan is going           (admin)
 *   GET  /api/settings/validate-path    check a media folder path       (admin)
 *   POST /api/settings/cache/clear      empty the transcode/image cache (admin)
 *   GET  /api/system                    status for the System section   (admin)
 * Saving reacts to a few changes straight away: the library watcher and
 * timer are reset, a new media folder triggers a full rescan, and a new
 * segment length empties the transcode cache. The settings themselves are
 * defined and checked in modules/settings.
 */

import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import {
  HWACCEL_MODES,
  canChangeSettings,
  clearSettingsCache,
  getSettings,
  saveAndApplySettings,
  settingsFor,
  validateMediaPath,
  visibleSettings,
} from '../modules/settings/settings.service.js';
import { applyLibrarySettings, triggerScan } from '../library/manager.js';
import { scanState } from '../modules/library/scanner/scan-state.js';
import { hardwareCapabilities, hardwareStatus } from '../media/hwaccel.js';
import { APP_VERSION } from '../version.js';
import { activeJobs, resetTranscodes } from '../modules/transcode/transcode.service.js';
import { cacheSizeBytes, clearImageCache } from '../media/cache.js';
import { clearDownloads } from '../media/downloads.js';
import { QUALITY_CHOICES } from '../media/renditions.js';
import { libraryStats } from '../modules/library/library.service.js';
import { classifyAllVertical } from '../modules/video/video.repository.js';

export function registerSettingsRoutes(app: FastifyInstance): void {
  const adminOnly = { config: { admin: true } };

  // The user's settings, plus the lists the page's drop-downs offer.
  app.get('/api/settings', async (request) => {
    const user = request.user!;
    return {
      settings: visibleSettings(settingsFor(user.id), user.isAdmin),
      choices: {
        quality: QUALITY_CHOICES,
        sorts: ['date_desc', 'date_asc', 'title_asc', 'title_desc', 'added_desc', 'added_asc'],
        presets: ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium'],
        themes: ['system', 'dark', 'light'],
        hwaccel: HWACCEL_MODES,
      },
    };
  });

  // Save settings, then apply anything that needs acting on now.
  app.put<{ Body: unknown }>('/api/settings', async (request, reply) => {
    const user = request.user!;
    const body = request.body ?? {};
    if (!canChangeSettings(body, user.isAdmin)) {
      return reply.code(403).send({ error: 'Only an administrator can change library or transcoding settings' });
    }
    const next = await saveAndApplySettings(user.id, body, user.isAdmin, {
      applyLibrarySettings,
      resetTranscodes,
      triggerScan: (reason, full) => void triggerScan(reason, full),
    });

    return { settings: visibleSettings(next, user.isAdmin) };
  });

  // "Scan now" / "Full rescan"; runs in the background.
  app.post<{ Body: { full?: unknown } }>('/api/settings/scan', adminOnly, async (request) => {
    const body = request.body ?? {};
    const full = body.full === true;
    void triggerScan('manual', full);
    return { started: true, full };
  });

  app.get('/api/settings/scan-status', adminOnly, async () => ({ scan: scanState }));

  app.post('/api/settings/shorts/classify', adminOnly, async () => ({ processed: classifyAllVertical() }));

  // Checks a media folder path before it is saved, listing a few channel folders found there.
  app.get<{ Querystring: { path?: unknown } }>('/api/settings/validate-path', adminOnly, async (request) => {
    const query = request.query ?? {};
    return validateMediaPath(query.path);
  });

  // Empty the transcode cache, the image cache, or both.
  app.post<{ Body: { which?: unknown } }>('/api/settings/cache/clear', adminOnly, async (request) => {
    const body = request.body ?? {};
    const which = await clearSettingsCache(body.which, {
      resetTranscodes,
      clearDownloads,
      clearImageCache,
    });
    return { ok: true, cleared: which };
  });

  // Library numbers, scan state, encoder status, cache use, folders and version.
  app.get('/api/system', adminOnly, async (request) => {
    const caps = hardwareCapabilities();
    return {
      library: libraryStats(request.user!),
      scan: scanState,
      transcode: {
        status: hardwareStatus(),
        ffmpegVersion: caps.ffmpegVersion,
        vaapiDevice: caps.vaapiDevice,
        available: caps.available,
        tested: caps.tested,
        details: caps.details,
        error: caps.error,
        activeJobs: activeJobs(),
      },
      cache: {
        bytes: await cacheSizeBytes(),
        limitBytes: getSettings().transcode.cacheSizeGb * 1024 * 1024 * 1024,
      },
      paths: {
        media: getSettings().library.mediaPath,
        data: config.dataDir,
        cache: config.cacheDir,
      },
      version: APP_VERSION,
    };
  });
}

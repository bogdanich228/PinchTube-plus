/*
 * security.ts — request security shared by the complete Fastify application.
 *
 * Signed cookies resolve the current user once for each request. The request
 * hook then protects private API routes, rejects changes without the CSRF
 * header, and the response hook adds security and API cache headers.
 */

import type { FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { loadSessionSecret } from '../config.js';
import { readSessionToken, sessionUser, setupRequired } from '../auth.js';

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "connect-src 'self'",
    "font-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

/** Methods that only read; anything else counts as a change and needs the CSRF header. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Registers signed cookies plus authentication, CSRF, security and cache hooks. */
export async function registerSecurity(app: FastifyInstance): Promise<void> {
  // Signed cookies carry the login session (see auth.ts).
  await app.register(cookie, { secret: loadSessionSecret() });

  app.decorateRequest('user', null);

  // Resolve the signed-in user once per request, then gate the API on it. The
  // decision uses the route Fastify actually matched rather than the raw URL,
  // so an oddly encoded path cannot be read one way here and another way by
  // the router. Every /api/ route is private unless marked public.
  app.addHook('onRequest', async (request, reply) => {
    request.user = sessionUser(readSessionToken(request));

    const route = request.routeOptions.url;
    const isApi = request.url.startsWith('/api/') || Boolean(route?.startsWith('/api/'));
    if (!isApi) return;

    // @fastify/static registers /* for its catch-all route. It is not an API
    // route even when the raw URL starts with /api/, so leave it to the
    // application's API-aware not-found handler.
    if (!route || route === '/*') return;

    // Requests that change anything must carry a header a plain HTML form or
    // a cross-site <img> cannot add, which shuts out cross-site request forgery
    // even from a sibling subdomain that SameSite cookies would let through.
    if (!SAFE_METHODS.has(request.method) && !request.headers['x-requested-with']) {
      return reply.code(403).send({ error: 'Missing X-Requested-With header' });
    }

    const routeConfig = request.routeOptions.config ?? {};
    if (routeConfig.public) return;
    if (!request.user) {
      return reply.code(401).send({
        error: 'Authentication required',
        setupRequired: setupRequired(),
      });
    }
    if (routeConfig.admin && !request.user.isAdmin) {
      return reply.code(403).send({ error: 'Only an administrator can do that' });
    }
  });

  // Security headers on every response, and no caching of private API data.
  app.addHook('onSend', async (request, reply, payload) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) reply.header(name, value);
    // Personal API data must never sit in a shared or on-disk cache.
    if (request.url.startsWith('/api/') && !reply.hasHeader('Cache-Control')) {
      reply.header('Cache-Control', 'no-store');
    }
    return payload;
  });
}

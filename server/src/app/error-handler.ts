/*
 * error-handler.ts — last-resort HTTP error boundary.
 *
 * Routes keep returning their established domain responses themselves. This
 * handler only covers exceptions that escaped that boundary, logging their
 * cause on the server while keeping implementation details out of API output.
 */

import type { FastifyInstance } from 'fastify';

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    // Do not attach headers, bodies or the raw URL: those can contain cookies,
    // credentials or other user-provided data. The matched route is enough to
    // correlate the failure with the subsystem without exposing that data.
    request.log.error(
      {
        err: error,
        request: {
          method: request.method,
          route: request.routeOptions.url ?? 'unmatched',
        },
      },
      'Unhandled request error',
    );

    if (request.url.startsWith('/api/')) {
      return reply.code(500).send({ error: 'Internal server error' });
    }
    return reply.code(500).type('text/plain; charset=utf-8').send('Internal server error');
  });
}

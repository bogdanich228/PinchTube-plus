import type { FastifyInstance } from 'fastify';
import { createPerson, deletePerson, findPerson, listPeople, removeActorBanner, renamePerson, savePersonImage } from '../modules/people/people.service.js';

const MAX_NAME = 120;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

interface IdParams { id: string; }
interface ActorBody { name?: unknown; description?: unknown; }

function parseDescription(value: unknown): string | null | undefined | false {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string' || value.length > 20_000) return false;
  return value.trim() || null;
}

export function registerActorRoutes(app: FastifyInstance): void {
  app.get('/api/actors', async (request) => ({ items: listPeople(request.user!, 'actor') }));

  app.get<{ Params: IdParams }>('/api/actors/:id', async (request, reply) => {
    const id = request.params.id;
    const actor = findPerson(request.user!, 'actor', id);
    if (!actor) return reply.code(404).send({ error: 'Actor not found' });
    return { actor };
  });

  app.post<{ Body: ActorBody }>('/api/actors', { config: { admin: true } }, async (request, reply) => {
    const body = request.body ?? {};
    const description = parseDescription(body.description);
    if (description === false) return reply.code(400).send({ error: 'Invalid actor description' });
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    const actor = createPerson('actor', name, description);
    if (actor === 'duplicate') return reply.code(409).send({ error: 'An actor with that name already exists' });
    return { actor };
  });

  app.put<{ Params: IdParams; Body: ActorBody }>('/api/actors/:id', { config: { admin: true } }, async (request, reply) => {
    const id = request.params.id;
    const body = request.body ?? {};
    const description = parseDescription(body.description);
    if (description === false) return reply.code(400).send({ error: 'Invalid actor description' });
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    const actor = renamePerson(request.user!, 'actor', id, name, description);
    if (actor === 'missing') return reply.code(404).send({ error: 'Actor not found' });
    if (actor === 'duplicate') return reply.code(409).send({ error: 'An actor with that name already exists' });
    return { actor };
  });

  for (const art of ['image', 'banner'] as const) {
    app.put<{ Params: IdParams; Body: unknown }>(`/api/actors/:id/${art}`, { config: { admin: true }, bodyLimit: MAX_UPLOAD_BYTES }, async (request, reply) => {
      const id = request.params.id;
      const actor = await savePersonImage(request.user!, 'actor', id, request.body, art);
      if (actor === 'missing') return reply.code(404).send({ error: 'Actor not found' });
      if (actor === 'unsupported') return reply.code(415).send({ error: 'Use a JPEG, PNG or WebP image' });
      if (actor && 'error' in actor) return reply.code(400).send({ error: actor.error });
      return { actor };
    });
  }

  app.delete<{ Params: IdParams }>('/api/actors/:id/banner', { config: { admin: true } }, async (request, reply) => {
    if (!(await removeActorBanner(request.params.id))) return reply.code(404).send({ error: 'Actor not found' });
    return { ok: true };
  });

  app.delete<{ Params: IdParams }>('/api/actors/:id', { config: { admin: true } }, async (request, reply) => {
    const id = request.params.id;
    if (!(await deletePerson('actor', id))) return reply.code(404).send({ error: 'Actor not found' });
    return { ok: true };
  });
}

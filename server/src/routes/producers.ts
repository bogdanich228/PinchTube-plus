import type { FastifyInstance } from 'fastify';
import { createPerson, deletePerson, findPerson, listPeople, renamePerson, savePersonImage } from '../modules/people/people.service.js';

const MAX_NAME = 120;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

interface IdParams { id: string; }
interface NameBody { name?: unknown; }

export function registerProducerRoutes(app: FastifyInstance): void {
  app.get('/api/producers', async (request) => ({ items: listPeople(request.user!, 'producer') }));

  app.get<{ Params: IdParams }>('/api/producers/:id', async (request, reply) => {
    const id = request.params.id;
    const producer = findPerson(request.user!, 'producer', id);
    if (!producer) return reply.code(404).send({ error: 'Producer not found' });
    return { producer };
  });

  app.post<{ Body: NameBody }>('/api/producers', { config: { admin: true } }, async (request, reply) => {
    const body = request.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    const producer = createPerson('producer', name);
    if (producer === 'duplicate') return reply.code(409).send({ error: 'A producer with that name already exists' });
    return { producer };
  });

  app.put<{ Params: IdParams; Body: NameBody }>('/api/producers/:id', { config: { admin: true } }, async (request, reply) => {
    const id = request.params.id;
    const body = request.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    const producer = renamePerson(request.user!, 'producer', id, name);
    if (producer === 'missing') return reply.code(404).send({ error: 'Producer not found' });
    if (producer === 'duplicate') return reply.code(409).send({ error: 'A producer with that name already exists' });
    return { producer };
  });

  app.put<{ Params: IdParams; Body: unknown }>('/api/producers/:id/image', { config: { admin: true }, bodyLimit: MAX_UPLOAD_BYTES }, async (request, reply) => {
    const id = request.params.id;
    const producer = await savePersonImage(request.user!, 'producer', id, request.body);
    if (producer === 'missing') return reply.code(404).send({ error: 'Producer not found' });
    if (producer === 'unsupported') return reply.code(415).send({ error: 'Use a JPEG, PNG or WebP image' });
    if (producer && 'error' in producer) return reply.code(400).send({ error: producer.error });
    return { producer };
  });

  app.delete<{ Params: IdParams }>('/api/producers/:id', { config: { admin: true } }, async (request, reply) => {
    const id = request.params.id;
    if (!(await deletePerson('producer', id))) return reply.code(404).send({ error: 'Producer not found' });
    return { ok: true };
  });
}

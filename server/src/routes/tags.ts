import type { FastifyInstance } from 'fastify';
import { cleanTagName, createTag, deleteTag, findTag, listTags, TAG_NAME_MAX } from '../modules/tag/tag.service.js';

interface TagParams { id: string; }
interface TagBody { name?: unknown; }

export function registerTagRoutes(app: FastifyInstance): void {
  app.get('/api/tags', async (request) => ({ items: listTags(request.user!) }));
  app.get<{ Params: TagParams }>('/api/tags/:id', async (request, reply) => {
    const tag = findTag(request.user!, request.params.id);
    if (!tag) return reply.code(404).send({ error: 'Tag not found' });
    return { tag };
  });
  app.post<{ Body: TagBody }>('/api/tags', { config: { admin: true } }, async (request, reply) => {
    const name = cleanTagName(request.body?.name);
    if (!name || name.length > TAG_NAME_MAX || /\s/.test(name)) return reply.code(400).send({ error: 'Use one tag of up to 80 characters, without spaces' });
    const tag = createTag(name);
    if (tag === 'duplicate') return reply.code(409).send({ error: 'That tag already exists' });
    return { tag };
  });
  app.delete<{ Params: TagParams }>('/api/tags/:id', { config: { admin: true } }, async (request, reply) => {
    if (!deleteTag(request.params.id)) return reply.code(404).send({ error: 'Tag not found' });
    return { ok: true };
  });
}

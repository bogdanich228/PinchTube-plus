import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';

const MAX_NAME = 80;

function cleanName(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/^#+/, '') : '';
}

function listTags() {
  return db.prepare(`
    SELECT t.id, t.name, COUNT(vt.video_id) AS videoCount
      FROM tags t LEFT JOIN video_tags vt ON vt.tag_id = t.id
     GROUP BY t.id ORDER BY t.name COLLATE NOCASE
  `).all() as { id: string; name: string; videoCount: number }[];
}

export function registerTagRoutes(app: FastifyInstance): void {
  app.get('/api/tags', async () => ({ items: listTags() }));
  app.get('/api/tags/:id', async (request, reply) => {
    const tag = listTags().find((entry) => entry.id === String((request.params as any).id));
    if (!tag) return reply.code(404).send({ error: 'Tag not found' });
    return { tag };
  });
  app.post('/api/tags', { config: { admin: true } }, async (request, reply) => {
    const name = cleanName((request.body as any)?.name);
    if (!name || name.length > MAX_NAME || /\s/.test(name)) return reply.code(400).send({ error: 'Use one tag of up to 80 characters, without spaces' });
    const tag = { id: crypto.randomUUID(), name, videoCount: 0 };
    try { db.prepare('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)').run(tag.id, tag.name, Date.now()); }
    catch { return reply.code(409).send({ error: 'That tag already exists' }); }
    return { tag };
  });
  app.delete('/api/tags/:id', { config: { admin: true } }, async (request, reply) => {
    const result = db.prepare('DELETE FROM tags WHERE id = ?').run(String((request.params as any).id));
    if (!result.changes) return reply.code(404).send({ error: 'Tag not found' });
    return { ok: true };
  });
}

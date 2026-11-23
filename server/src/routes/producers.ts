import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';

const MAX_NAME = 120;

function listProducers() {
  return db.prepare(`
    SELECT p.id, p.name, COUNT(vp.video_id) AS videoCount
      FROM producers p LEFT JOIN video_producers vp ON vp.producer_id = p.id
     GROUP BY p.id ORDER BY p.name COLLATE NOCASE
  `).all() as { id: string; name: string; videoCount: number }[];
}

export function registerProducerRoutes(app: FastifyInstance): void {
  app.get('/api/producers', async () => ({ items: listProducers() }));

  app.post('/api/producers', { config: { admin: true } }, async (request, reply) => {
    const name = typeof (request.body as any)?.name === 'string' ? (request.body as any).name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    const producer = { id: crypto.randomUUID(), name, videoCount: 0 };
    try { db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run(producer.id, name, Date.now()); }
    catch { return reply.code(409).send({ error: 'A producer with that name already exists' }); }
    return { producer };
  });

  app.delete('/api/producers/:id', { config: { admin: true } }, async (request, reply) => {
    const result = db.prepare('DELETE FROM producers WHERE id = ?').run(String((request.params as any).id));
    if (!result.changes) return reply.code(404).send({ error: 'Producer not found' });
    return { ok: true };
  });
}

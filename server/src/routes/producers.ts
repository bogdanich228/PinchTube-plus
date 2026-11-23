import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';
import { paths } from '../config.js';
import { BadImageError, saveChannelImage } from '../media/images.js';

const MAX_NAME = 120;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function listProducers() {
  return db.prepare(`
    SELECT p.id, p.name, p.image_version AS imageVersion, COUNT(vp.video_id) AS videoCount
      FROM producers p LEFT JOIN video_producers vp ON vp.producer_id = p.id
     GROUP BY p.id ORDER BY p.name COLLATE NOCASE
  `).all() as { id: string; name: string; imageVersion: number; videoCount: number }[];
}

export function registerProducerRoutes(app: FastifyInstance): void {
  app.get('/api/producers', async () => ({ items: listProducers() }));

  app.get('/api/producers/:id', async (request, reply) => {
    const id = String((request.params as any).id);
    const producer = listProducers().find((entry) => entry.id === id);
    if (!producer) return reply.code(404).send({ error: 'Producer not found' });
    return { producer };
  });

  app.post('/api/producers', { config: { admin: true } }, async (request, reply) => {
    const name = typeof (request.body as any)?.name === 'string' ? (request.body as any).name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    const producer = { id: crypto.randomUUID(), name, imageVersion: 0, videoCount: 0 };
    try { db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run(producer.id, producer.name, Date.now()); }
    catch { return reply.code(409).send({ error: 'A producer with that name already exists' }); }
    return { producer };
  });

  app.put('/api/producers/:id', { config: { admin: true } }, async (request, reply) => {
    const { id } = request.params as any;
    const name = typeof (request.body as any)?.name === 'string' ? (request.body as any).name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    try {
      const result = db.prepare('UPDATE producers SET name = ? WHERE id = ?').run(name, String(id));
      if (!result.changes) return reply.code(404).send({ error: 'Producer not found' });
    } catch { return reply.code(409).send({ error: 'A producer with that name already exists' }); }
    return { producer: listProducers().find((producer) => producer.id === id) };
  });

  app.put('/api/producers/:id/image', { config: { admin: true }, bodyLimit: MAX_UPLOAD_BYTES }, async (request, reply) => {
    const id = String((request.params as any).id);
    if (!db.prepare('SELECT 1 FROM producers WHERE id = ?').get(id)) return reply.code(404).send({ error: 'Producer not found' });
    if (!Buffer.isBuffer(request.body)) return reply.code(415).send({ error: 'Use a JPEG, PNG or WebP image' });
    try { await saveChannelImage(request.body, path.join(paths.producerImages, `${id}.jpg`), 512); }
    catch (err) { return reply.code(400).send({ error: err instanceof BadImageError ? err.message : 'Image could not be saved' }); }
    db.prepare('UPDATE producers SET image_version = image_version + 1 WHERE id = ?').run(id);
    return { producer: listProducers().find((producer) => producer.id === id) };
  });

  app.delete('/api/producers/:id', { config: { admin: true } }, async (request, reply) => {
    const id = String((request.params as any).id);
    const result = db.prepare('DELETE FROM producers WHERE id = ?').run(id);
    if (!result.changes) return reply.code(404).send({ error: 'Producer not found' });
    await fs.rm(path.join(paths.producerImages, `${id}.jpg`), { force: true });
    return { ok: true };
  });
}

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';
import { paths } from '../config.js';
import { BadImageError, saveChannelImage } from '../media/images.js';

const MAX_NAME = 120;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function listActors() {
  return db.prepare(`
    SELECT a.id, a.name, a.image_version AS imageVersion, COUNT(va.video_id) AS videoCount
      FROM actors a LEFT JOIN video_actors va ON va.actor_id = a.id
     GROUP BY a.id ORDER BY a.name COLLATE NOCASE
  `).all() as { id: string; name: string; imageVersion: number; videoCount: number }[];
}

export function registerActorRoutes(app: FastifyInstance): void {
  app.get('/api/actors', async () => ({ items: listActors() }));

  app.get('/api/actors/:id', async (request, reply) => {
    const id = String((request.params as any).id);
    const actor = listActors().find((entry) => entry.id === id);
    if (!actor) return reply.code(404).send({ error: 'Actor not found' });
    return { actor };
  });

  app.post('/api/actors', { config: { admin: true } }, async (request, reply) => {
    const name = typeof (request.body as any)?.name === 'string' ? (request.body as any).name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    const actor = { id: crypto.randomUUID(), name, imageVersion: 0, videoCount: 0 };
    try {
      db.prepare('INSERT INTO actors (id, name, created_at) VALUES (?, ?, ?)').run(actor.id, actor.name, Date.now());
    } catch {
      return reply.code(409).send({ error: 'An actor with that name already exists' });
    }
    return { actor };
  });

  app.put('/api/actors/:id', { config: { admin: true } }, async (request, reply) => {
    const { id } = request.params as any;
    const name = typeof (request.body as any)?.name === 'string' ? (request.body as any).name.trim() : '';
    if (!name || name.length > MAX_NAME) return reply.code(400).send({ error: `The name must be 1 to ${MAX_NAME} characters` });
    try {
      const result = db.prepare('UPDATE actors SET name = ? WHERE id = ?').run(name, String(id));
      if (!result.changes) return reply.code(404).send({ error: 'Actor not found' });
    } catch { return reply.code(409).send({ error: 'An actor with that name already exists' }); }
    return { actor: listActors().find((actor) => actor.id === id) };
  });

  app.put('/api/actors/:id/image', { config: { admin: true }, bodyLimit: MAX_UPLOAD_BYTES }, async (request, reply) => {
    const id = String((request.params as any).id);
    if (!db.prepare('SELECT 1 FROM actors WHERE id = ?').get(id)) return reply.code(404).send({ error: 'Actor not found' });
    if (!Buffer.isBuffer(request.body)) return reply.code(415).send({ error: 'Use a JPEG, PNG or WebP image' });
    try { await saveChannelImage(request.body, path.join(paths.actorImages, `${id}.jpg`), 512); }
    catch (err) { return reply.code(400).send({ error: err instanceof BadImageError ? err.message : 'Image could not be saved' }); }
    db.prepare('UPDATE actors SET image_version = image_version + 1 WHERE id = ?').run(id);
    return { actor: listActors().find((actor) => actor.id === id) };
  });

  app.delete('/api/actors/:id', { config: { admin: true } }, async (request, reply) => {
    const id = String((request.params as any).id);
    const result = db.prepare('DELETE FROM actors WHERE id = ?').run(id);
    if (!result.changes) return reply.code(404).send({ error: 'Actor not found' });
    await fs.rm(path.join(paths.actorImages, `${id}.jpg`), { force: true });
    return { ok: true };
  });
}

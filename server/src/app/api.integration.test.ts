import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let temporaryRoot = '';
let app: FastifyInstance;
let db: Database.Database;
let closeDatabase: (() => void) | undefined;
let adminCookie = '';
let regularCookie = '';

function json<T>(response: { payload: string }): T {
  return JSON.parse(response.payload);
}

function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const setCookie = response.headers['set-cookie'];
  const value = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return String(value).split(';', 1)[0];
}

const jsonHeaders = { 'content-type': 'application/json', 'x-requested-with': 'XMLHttpRequest' };
type VideoList = { items: { id: string; title: string }[]; total: number; page: number; pageSize: number };
type PersonResponse = { actor?: { id: string }; producer?: { id: string }; tag?: { id: string } };

beforeAll(async () => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pinchtube-api-test-'));
  const publicDir = path.join(temporaryRoot, 'public');
  const mediaRoot = path.join(temporaryRoot, 'media');
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(path.join(publicDir, 'index.html'), '<!doctype html>');
  process.env.DATA_DIR = path.join(temporaryRoot, 'data');
  process.env.CACHE_DIR = path.join(temporaryRoot, 'cache');
  process.env.INFO_DIR = path.join(temporaryRoot, 'info');
  process.env.MEDIA_DIR = mediaRoot;
  process.env.PUBLIC_DIR = publicDir;
  process.env.FFPROBE_PATH = path.join(temporaryRoot, 'no-ffprobe');

  const [{ createApp }, auth, database] = await Promise.all([
    import('./create-app.js'),
    import('../auth.js'),
    import('../db/index.js'),
  ]);
  app = await createApp();
  db = database.db;
  closeDatabase = () => db.close();
  const admin = auth.createUser('api-admin', 'test-password', true);
  const regular = auth.createUser('api-regular', 'test-password', false);
  db.prepare('UPDATE users SET all_channels = 0 WHERE id = ?').run(regular.id);
  db.prepare('INSERT INTO channels (id, folder, path, title, last_seen) VALUES (?, ?, ?, ?, ?)').run('visible', 'visible', path.join(mediaRoot, 'visible'), 'Visible', 1);
  db.prepare('INSERT INTO channels (id, folder, path, title, last_seen) VALUES (?, ?, ?, ?, ?)').run('hidden', 'hidden', path.join(mediaRoot, 'hidden'), 'Hidden', 1);
  db.prepare('INSERT INTO user_channels (user_id, channel_id) VALUES (?, ?)').run(regular.id, 'visible');
  const insertVideo = db.prepare('INSERT INTO videos (id, channel_id, path, dir, rel_path, title, plot, aired, size, added_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertVideo.run('alpha', 'visible', path.join(mediaRoot, 'visible', 'alpha.mp4'), path.join(mediaRoot, 'visible'), 'visible/alpha.mp4', 'Alpha', 'first searchable item', 10, 100, 10, 10);
  insertVideo.run('bravo', 'hidden', path.join(mediaRoot, 'hidden', 'bravo.mp4'), path.join(mediaRoot, 'hidden'), 'hidden/bravo.mp4', 'Bravo', 'second item', 20, 200, 20, 20);
  const regularToken = auth.createSession(regular.id, 'vitest');
  regularCookie = `${auth.SESSION_COOKIE}=${app.signCookie(regularToken)}`;
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: jsonHeaders, payload: { username: 'api-admin', password: 'test-password' } });
  expect(login.statusCode).toBe(200);
  adminCookie = cookieFrom(login);
});

afterAll(async () => {
  await app?.close();
  closeDatabase?.();
  if (temporaryRoot) fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

describe('API integration and access control', () => {
  it('restricts index diagnostics and rejects traversal through its file actions', async () => {
    const url = '/api/channels/visible/index-diagnostics';
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url, headers: { cookie: regularCookie } })).statusCode).toBe(403);
    const response = await app.inject({ method: 'GET', url, headers: { cookie: adminCookie } });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    for (const action of ['probe', 'rescan']) {
      const payload = { relativePath: '../hidden/bravo.mp4' };
      expect((await app.inject({ method: 'POST', url: `${url}/${action}`, headers: { ...jsonHeaders, cookie: regularCookie }, payload })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: `${url}/${action}`, headers: { ...jsonHeaders, cookie: adminCookie }, payload })).statusCode).toBe(400);
    }
  });

  it('enforces auth, role, visibility and CSRF while exposing filtered library data', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/videos' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'api-admin', password: 'test-password' } })).statusCode).toBe(403);
    expect(json<{ user: { username: string; isAdmin: boolean } }>(await app.inject({ method: 'GET', url: '/api/auth/status', headers: { cookie: adminCookie } })).user).toMatchObject({ username: 'api-admin', isAdmin: true });

    expect((await app.inject({ method: 'GET', url: '/api/users', headers: { cookie: regularCookie } })).statusCode).toBe(403);
    const regularVideos = json<VideoList>(await app.inject({ method: 'GET', url: '/api/videos?limit=10', headers: { cookie: regularCookie } }));
    expect(regularVideos).toMatchObject({ total: 1, page: 1, pageSize: 10 });
    expect(regularVideos.items.map((video) => video.id)).toEqual(['alpha']);
    expect((await app.inject({ method: 'GET', url: '/api/videos/bravo', headers: { cookie: regularCookie } })).statusCode).toBe(404);

    const sorted = json<VideoList>(await app.inject({ method: 'GET', url: '/api/videos?limit=1&page=1&sort=title_desc', headers: { cookie: adminCookie } }));
    expect(sorted).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect(sorted.items[0]).toMatchObject({ id: 'bravo', title: 'Bravo' });
    expect(json<VideoList>(await app.inject({ method: 'GET', url: '/api/videos?limit=1&page=2&sort=title_desc', headers: { cookie: adminCookie } })).items[0]).toMatchObject({ id: 'alpha' });
    expect(json<VideoList>(await app.inject({ method: 'GET', url: '/api/videos?q=searchable', headers: { cookie: adminCookie } })).items.map((video) => video.id)).toEqual(['alpha']);
    expect(json<VideoList>(await app.inject({ method: 'GET', url: '/api/videos?q=does-not-exist', headers: { cookie: adminCookie } }))).toMatchObject({ items: [], total: 0 });

    expect((await app.inject({ method: 'PUT', url: '/api/videos/alpha/metadata', headers: { cookie: adminCookie, 'content-type': 'application/json' }, payload: { title: 'Rejected by CSRF' } })).statusCode).toBe(403);
    expect(db.prepare('SELECT title FROM videos WHERE id = ?').get('alpha')).toEqual({ title: 'Alpha' });

    const actor = json<PersonResponse>(await app.inject({ method: 'POST', url: '/api/actors', headers: { ...jsonHeaders, cookie: adminCookie }, payload: { name: 'Actor' } })).actor!;
    const producer = json<PersonResponse>(await app.inject({ method: 'POST', url: '/api/producers', headers: { ...jsonHeaders, cookie: adminCookie }, payload: { name: 'Producer' } })).producer!;
    const tag = json<PersonResponse>(await app.inject({ method: 'POST', url: '/api/tags', headers: { ...jsonHeaders, cookie: adminCookie }, payload: { name: '#tag' } })).tag!;
    expect(json<PersonResponse>(await app.inject({ method: 'PUT', url: `/api/actors/${actor.id}`, headers: { ...jsonHeaders, cookie: adminCookie }, payload: { name: 'Renamed Actor' } })).actor).toMatchObject({ id: actor.id });
    expect(json<PersonResponse>(await app.inject({ method: 'PUT', url: `/api/producers/${producer.id}`, headers: { ...jsonHeaders, cookie: adminCookie }, payload: { name: 'Renamed Producer' } })).producer).toMatchObject({ id: producer.id });
    expect((await app.inject({ method: 'POST', url: '/api/tags', headers: { ...jsonHeaders, cookie: adminCookie }, payload: { name: 'tag' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: '/api/actors/missing', headers: { cookie: adminCookie } })).statusCode).toBe(404);

    const metadata = await app.inject({
      method: 'PUT', url: '/api/videos/alpha/metadata', headers: { ...jsonHeaders, cookie: adminCookie },
      payload: { title: 'Edited Alpha', plot: 'metadata edit', aired: '2025-03-04', youtubeId: 'dQw4w9WgXcQ', sourceUrl: 'https://example.test/source', actorIds: [actor.id], producerIds: [producer.id], tagIds: [tag.id] },
    });
    expect(metadata.statusCode).toBe(200);
    expect(json(metadata)).toMatchObject({ video: { id: 'alpha', title: 'Edited Alpha' }, actors: [{ id: actor.id }], producers: [{ id: producer.id }], tags: [{ id: tag.id }] });
    expect(json<VideoList>(await app.inject({ method: 'GET', url: `/api/videos?actor=${actor.id}`, headers: { cookie: adminCookie } }))).toMatchObject({ total: 1 });
    expect(json<VideoList>(await app.inject({ method: 'GET', url: '/api/videos?withoutActors=1', headers: { cookie: adminCookie } }))).toMatchObject({ total: 1, items: [{ id: 'bravo' }] });
    expect(json<VideoList>(await app.inject({ method: 'GET', url: '/api/videos?withoutProducers=1', headers: { cookie: adminCookie } }))).toMatchObject({ total: 1, items: [{ id: 'bravo' }] });
    const savedSections = await app.inject({ method: 'PUT', url: '/api/settings', headers: { ...jsonHeaders, cookie: adminCookie }, payload: { appearance: { visibleSections: { actors: false } } } });
    expect(savedSections.statusCode).toBe(200);
    expect(json<{ settings: { appearance: { visibleSections: Record<string, boolean> } } }>(savedSections).settings.appearance.visibleSections).toEqual({ channels: true, tags: true, actors: false, producers: true });
    expect((await app.inject({ method: 'PUT', url: '/api/videos/alpha/metadata', headers: { ...jsonHeaders, cookie: adminCookie }, payload: { title: 'Invalid producer selection', producerIds: [producer.id, 'missing'] } })).statusCode).toBe(400);
  });
});

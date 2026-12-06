import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let temporaryRoot = '';
let app: FastifyInstance;
let authenticatedCookie = '';
let regularCookie = '';
let closeDatabase: (() => void) | undefined;

beforeAll(async () => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pinchtube-security-test-'));
  const dataDir = path.join(temporaryRoot, 'data');
  const cacheDir = path.join(temporaryRoot, 'cache');
  const infoDir = path.join(temporaryRoot, 'info');
  const publicDir = path.join(temporaryRoot, 'public');
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(path.join(publicDir, 'index.html'), '<!doctype html>');

  process.env.DATA_DIR = dataDir;
  process.env.CACHE_DIR = cacheDir;
  process.env.INFO_DIR = infoDir;
  process.env.PUBLIC_DIR = publicDir;

  const [{ createApp }, auth, database] = await Promise.all([
    import('./create-app.js'),
    import('../auth.js'),
    import('../db/index.js'),
  ]);
  app = await createApp();
  const admin = auth.createUser('security-test-admin', 'test-password', true);
  const regularUser = auth.createUser('security-test-user', 'test-password', false);
  const cookieFor = (userId: number) => {
    const token = auth.createSession(userId, 'vitest');
    // signCookie returns the complete signed value expected by request.unsignCookie.
    return `${auth.SESSION_COOKIE}=${app.signCookie(token)}`;
  };
  authenticatedCookie = cookieFor(admin.id);
  regularCookie = cookieFor(regularUser.id);
  closeDatabase = () => database.db.close();
});

afterAll(async () => {
  await app?.close();
  closeDatabase?.();
  if (temporaryRoot) fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

describe('API security route matching', () => {
  it('keeps public and private routes distinct while unknown API routes return 404', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/queue' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/queue', headers: { cookie: authenticatedCookie } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/queue' })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/users', headers: { cookie: regularCookie } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/users', headers: { cookie: authenticatedCookie } })).statusCode).toBe(200);

    expect((await app.inject({ method: 'GET', url: '/api/not-a-route' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/not-a-route', headers: { cookie: authenticatedCookie } })).statusCode).toBe(404);
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let temporaryRoot = '';
let mediaRoot = '';
let db: Database.Database;
let closeDatabase: (() => void) | undefined;
let runScan: typeof import('./scan-runner.js').runScan;
let idFor: typeof import('./scan-runner.js').idFor;
let infoNfoPath: typeof import('./scan-runner.js').infoNfoPath;
let readVideoNfo: typeof import('../../../library/nfo.js').readVideoNfo;
let writeVideoNfo: typeof import('../../../library/nfo.js').writeVideoNfo;
let updateVideoMetadata: typeof import('../../video/video-metadata.service.js').updateVideoMetadata;
let createUser: typeof import('../../../auth.js').createUser;

beforeAll(async () => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pinchtube-scan-test-'));
  mediaRoot = path.join(temporaryRoot, 'media');
  const publicDir = path.join(temporaryRoot, 'public');
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(path.join(publicDir, 'index.html'), '<!doctype html>');
  process.env.DATA_DIR = path.join(temporaryRoot, 'data');
  process.env.CACHE_DIR = path.join(temporaryRoot, 'cache');
  process.env.INFO_DIR = path.join(temporaryRoot, 'info');
  process.env.MEDIA_DIR = mediaRoot;
  process.env.PUBLIC_DIR = publicDir;
  // Scanner behaviour for unreadable media is part of the contract; a missing
  // executable keeps this test independent of host ffprobe/ffmpeg packages.
  process.env.FFPROBE_PATH = path.join(temporaryRoot, 'no-ffprobe');

  const [scanner, nfo, metadata, auth, database] = await Promise.all([
    import('./scan-runner.js'),
    import('../../../library/nfo.js'),
    import('../../video/video-metadata.service.js'),
    import('../../../auth.js'),
    import('../../../db/index.js'),
  ]);
  runScan = scanner.runScan;
  idFor = scanner.idFor;
  infoNfoPath = scanner.infoNfoPath;
  readVideoNfo = nfo.readVideoNfo;
  writeVideoNfo = nfo.writeVideoNfo;
  updateVideoMetadata = metadata.updateVideoMetadata;
  createUser = auth.createUser;
  db = database.db;
  closeDatabase = () => db.close();
});

afterAll(() => {
  closeDatabase?.();
  if (temporaryRoot) fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

beforeEach(() => {
  fs.rmSync(mediaRoot, { recursive: true, force: true });
  fs.rmSync(path.join(temporaryRoot, 'info'), { recursive: true, force: true });
  db.exec('DELETE FROM channels; DELETE FROM scan_dirs; DELETE FROM actors; DELETE FROM producers; DELETE FROM tags; DELETE FROM users;');
});

function count(table: 'channels' | 'videos'): number {
  return (db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count;
}

function seedLibrary(): void {
  const channel = path.join(mediaRoot, 'Канал & 世界');
  const season = path.join(channel, 'Season 01');
  fs.mkdirSync(season, { recursive: true });
  fs.mkdirSync(path.join(mediaRoot, 'empty-channel'));
  fs.writeFileSync(path.join(channel, 'tvshow.nfo'), '<tvshow><title>Unicode channel</title><plot>описание</plot></tvshow>');
  fs.writeFileSync(path.join(season, 'episode.mp4'), 'not a real media container');
  writeVideoNfo(path.join(season, 'episode.nfo'), {
    title: 'Исходное название', plot: 'source metadata', credits: null, aired: Date.UTC(2025, 0, 1), showTitle: null,
    youtubeId: null, sourceUrl: null, season: null, episode: null,
  });
  fs.writeFileSync(path.join(season, 'damaged.mp4'), 'also not media');
  fs.writeFileSync(path.join(season, 'damaged.nfo'), 'not XML');
  fs.writeFileSync(path.join(season, 'ignored.txt'), 'ignore');
}

describe('library scanner integration', () => {
  it('scans new and unchanged media without duplicate rows, ignores unsupported files and forms empty channels', async () => {
    seedLibrary();

    const first = await runScan({ full: true });
    expect(first.error).toBeNull();
    expect(first.channelsSeen).toBe(2);
    expect(first.videosAdded).toBe(2);
    expect(count('channels')).toBe(2);
    expect(count('videos')).toBe(2);
    expect(db.prepare('SELECT title FROM channels WHERE folder = ?').get('Канал & 世界')).toEqual({ title: 'Unicode channel' });

    const second = await runScan();
    expect(second.error).toBeNull();
    expect(count('videos')).toBe(2);
    expect(db.prepare('SELECT COUNT(*) AS count FROM videos WHERE rel_path = ?').get('Канал & 世界/Season 01/episode.mp4')).toEqual({ count: 1 });
  });

  it('keeps edited mirrored metadata and relations across rescans and temporary removal', async () => {
    seedLibrary();
    await runScan({ full: true });
    const relPath = 'Канал & 世界/Season 01/episode.mp4';
    const videoId = idFor('video', relPath);
    const admin = createUser('scanner-admin', 'scanner-password', true);
    db.prepare('INSERT INTO actors (id, name, created_at) VALUES (?, ?, ?)').run('actor-id', 'актёр', 1);
    db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run('producer-id', 'producer', 1);
    db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run('producer-id-2', 'second producer', 1);
    db.prepare('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)').run('tag-id', 'тег', 1);

    const result = updateVideoMetadata(
      { id: admin.id, isAdmin: true, allChannels: true },
      videoId,
      { title: 'Ручная правка', plot: 'сохранённый Unicode-текст', aired: '2025-02-03', youtubeId: 'dQw4w9WgXcQ', sourceUrl: 'https://example.test/видео', actorIds: ['actor-id'], producerIds: ['producer-id', 'producer-id-2'], tagIds: ['tag-id'] },
    );
    expect(result).not.toHaveProperty('error');
    const mediaFile = path.join(mediaRoot, relPath);
    const mirror = infoNfoPath(mediaRoot, mediaFile);
    expect(readVideoNfo(mirror)).toMatchObject({ title: 'Ручная правка', actorIds: ['actor-id'], producerIds: ['producer-id', 'producer-id-2'], producerNames: ['producer', 'second producer'], tagIds: ['tag-id'] });

    await runScan({ full: true });
    expect(db.prepare('SELECT title FROM videos WHERE id = ?').get(videoId)).toEqual({ title: 'Ручная правка' });

    fs.rmSync(mediaFile);
    const removed = await runScan({ full: true });
    expect(removed.error).toBeNull();
    expect(db.prepare('SELECT 1 FROM videos WHERE id = ?').get(videoId)).toBeUndefined();

    fs.writeFileSync(mediaFile, 'reappeared media');
    const restored = await runScan({ full: true });
    expect(restored.error).toBeNull();
    expect(db.prepare('SELECT title FROM videos WHERE id = ?').get(videoId)).toEqual({ title: 'Ручная правка' });
    expect(db.prepare('SELECT actor_id FROM video_actors WHERE video_id = ?').get(videoId)).toEqual({ actor_id: 'actor-id' });
    expect(db.prepare('SELECT producer_id FROM video_producers WHERE video_id = ? ORDER BY position').all(videoId)).toEqual([{ producer_id: 'producer-id' }, { producer_id: 'producer-id-2' }]);
    expect(db.prepare('SELECT tag_id FROM video_tags WHERE video_id = ?').get(videoId)).toEqual({ tag_id: 'tag-id' });
  });

  it('imports portable names without trusting foreign or conflicting producer IDs', async () => {
    seedLibrary();
    await runScan({ full: true });
    const relPath = 'Канал & 世界/Season 01/episode.mp4';
    const videoId = idFor('video', relPath);
    db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run('local-one', 'Studio One', 1);
    db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run('local-two', 'Studio Two', 1);
    db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run('conflicting-id', 'Different Studio', 1);
    db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run('ambiguous-one', 'Acme Studio', 1);
    db.prepare('INSERT INTO producers (id, name, created_at) VALUES (?, ?, ?)').run('ambiguous-two', 'Acme  Studio', 1);
    const mirror = infoNfoPath(mediaRoot, path.join(mediaRoot, relPath));
    writeVideoNfo(mirror, {
      title: 'Portable metadata', plot: null, credits: null, aired: null, showTitle: null, youtubeId: null, sourceUrl: null, season: null, episode: null,
      producerIds: ['foreign-one', 'conflicting-id', 'foreign-ambiguous'],
      producerNames: ['Studio One', 'Studio Two', 'Acme Studio'],
    });

    await runScan({ full: true });
    expect(db.prepare('SELECT producer_id FROM video_producers WHERE video_id = ? ORDER BY position').all(videoId)).toEqual([
      { producer_id: 'local-one' }, { producer_id: 'local-two' },
    ]);
  });
});

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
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
let saveSettings: typeof import('../../settings/settings.service.js').saveSettings;
let diagnostics: typeof import('../index-diagnostics.service.js');
let scanState: typeof import('./scan-runner.js').scanState;
let config: typeof import('../../../config.js').config;
let fakeProbe = '';
let probeCalls = '';
const realFfmpeg = process.env.PINCHTUBE_TEST_FFMPEG;
const realFfprobe = process.env.PINCHTUBE_TEST_FFPROBE;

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
  fakeProbe = path.join(temporaryRoot, 'ffprobe');
  probeCalls = path.join(temporaryRoot, 'probe-calls');
  fs.writeFileSync(fakeProbe, `#!/bin/sh
echo called >> "${probeCalls}"
case "$(cat /dev/fd/3)" in
  broken*) echo 'invalid test media' >&2; exit 1 ;;
  transport*) container=mpegts ;;
  *) container=mov ;;
esac
printf '{"streams":[{"codec_type":"video","codec_name":"h264"}],"format":{"format_name":"%s","duration":"2"}}' "$container"`, { mode: 0o700 });
  process.env.FFPROBE_PATH = fakeProbe;

  const [scanner, nfo, metadata, auth, database, settings, indexDiagnostics, configuration] = await Promise.all([
    import('./scan-runner.js'),
    import('../../../library/nfo.js'),
    import('../../video/video-metadata.service.js'),
    import('../../../auth.js'),
    import('../../../db/index.js'),
    import('../../settings/settings.service.js'),
    import('../index-diagnostics.service.js'),
    import('../../../config.js'),
  ]);
  diagnostics = indexDiagnostics;
  scanState = scanner.scanState;
  config = configuration.config;
  saveSettings = settings.saveSettings;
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
  config.ffprobe = fakeProbe;
  fs.writeFileSync(probeCalls, '');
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
  fs.writeFileSync(path.join(season, 'episode.mp4'), 'container fixture');
  writeVideoNfo(path.join(season, 'episode.nfo'), {
    title: 'Исходное название', plot: 'source metadata', credits: null, aired: Date.UTC(2025, 0, 1), showTitle: null,
    youtubeId: null, sourceUrl: null, season: null, episode: null,
  });
  fs.writeFileSync(path.join(season, 'damaged.mp4'), 'container fixture with malformed sidecar');
  fs.writeFileSync(path.join(season, 'damaged.nfo'), 'not XML');
  fs.writeFileSync(path.join(season, 'ignored.txt'), 'ignore');
}

async function waitForScan(): Promise<void> {
  for (let index = 0; scanState.running && index < 100; index += 1) await delay(20);
  expect(scanState.running).toBe(false);
  expect(scanState.error).toBeNull();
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

  it('indexes every same-stem video, including TS, with separate editable metadata', async () => {
    seedLibrary();
    const folder = 'Канал & 世界';
    const parent = path.join(mediaRoot, folder, 'Season 01');
    const ts = path.join(parent, 'episode.TS');
    fs.writeFileSync(ts, 'transport fixture');
    fs.chmodSync(parent, 0o555);
    try {
      await runScan({ full: true });
      const get = db.prepare('SELECT container FROM videos WHERE rel_path = ?');
      expect(get.get(`${folder}/Season 01/episode.TS`)).toEqual({ container: 'mpegts' });
      expect(get.get(`${folder}/Season 01/episode.mp4`)).toEqual({ container: 'mov' });
      const tsMirror = infoNfoPath(mediaRoot, ts);
      const mp4Mirror = infoNfoPath(mediaRoot, path.join(parent, 'episode.mp4'));
      expect(tsMirror).not.toBe(mp4Mirror);
      expect(readVideoNfo(tsMirror)?.title).toBe('Исходное название');
      expect(readVideoNfo(mp4Mirror)?.title).toBe('Исходное название');
      expect(fs.readdirSync(parent).sort()).toEqual(['damaged.mp4', 'damaged.nfo', 'episode.TS', 'episode.mp4', 'episode.nfo', 'ignored.txt']);
      expect(fs.readFileSync(ts, 'utf8')).toBe('transport fixture');
    } finally {
      fs.chmodSync(parent, 0o755);
    }
  });

  it('indexes long filenames without exceeding the metadata volume’s filename limit', async () => {
    const folder = 'long-name';
    fs.mkdirSync(path.join(mediaRoot, folder), { recursive: true });
    const filename = `${'x'.repeat(252)}.ts`;
    const file = path.join(mediaRoot, folder, filename);
    fs.writeFileSync(file, 'transport fixture');
    await runScan({ full: true });
    expect(db.prepare('SELECT path FROM videos WHERE rel_path = ?').get(`${folder}/${filename}`)).toEqual({ path: file });
    expect(readVideoNfo(infoNfoPath(mediaRoot, file))?.title).toBe('x'.repeat(252));
    expect(fs.readdirSync(path.join(mediaRoot, folder))).toEqual([filename]);
  });

  it('retries changed media even when the directory mtime has not moved', async () => {
    seedLibrary();
    const file = path.join(mediaRoot, 'Канал & 世界', 'Season 01', 'recover.ts');
    fs.writeFileSync(file, 'broken');
    await runScan({ full: true });
    const channelId = idFor('channel', 'Канал & 世界');
    const rel = 'Season 01/recover.ts';
    const viewer = { id: 801, isAdmin: true, allChannels: true };
    const callsBeforeInventory = fs.readFileSync(probeCalls, 'utf8');
    expect(await diagnostics.channelDiagnostics(viewer, channelId, { q: 'recover', refresh: '1' })).toMatchObject({
      items: [{ relativePath: rel, status: 'metadata', detail: 'invalid test media', inLibrary: false }],
    });
    expect(fs.readFileSync(probeCalls, 'utf8')).toBe(callsBeforeInventory);
    await runScan();
    expect(fs.readFileSync(probeCalls, 'utf8')).toBe(callsBeforeInventory);
    fs.writeFileSync(file, 'transport fixture now complete');
    await runScan();
    expect(await diagnostics.channelDiagnostics(viewer, channelId, { q: 'recover', refresh: '1' })).toMatchObject({
      items: [{ relativePath: rel, status: 'indexed', inLibrary: true, detail: null }],
    });
    expect(db.prepare('SELECT 1 FROM scan_issues WHERE path = ?').get(file)).toBeUndefined();
  });

  it('combines live disk entries, catalog rules and missing database rows, with paginated filters', async () => {
    seedLibrary();
    const folder = 'Канал & 世界';
    const channel = path.join(mediaRoot, folder);
    const parent = path.join(channel, 'Season 01');
    fs.writeFileSync(path.join(parent, 'pending.part.ts'), 'transport fixture');
    fs.writeFileSync(path.join(parent, '.hidden.ts'), 'transport fixture');
    const deep = path.join(channel, '1', '2', '3', '4', '5');
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(deep, 'too-deep.ts'), 'transport fixture');
    for (let index = 0; index < 45; index += 1) fs.writeFileSync(path.join(channel, `doc-${index}.txt`), 'text');
    await runScan({ full: true });
    const { id } = createUser('index-admin', 'index-password', true);
    saveSettings(id, { ui: { hideWatched: true } }, true);
    const videoId = idFor('video', `${folder}/Season 01/episode.mp4`);
    db.prepare('INSERT INTO progress (user_id, video_id, watched, updated_at) VALUES (?, ?, 1, 1)').run(id, videoId);
    fs.unlinkSync(path.join(parent, 'damaged.mp4'));
    fs.writeFileSync(path.join(parent, 'new.ts'), 'transport fixture');
    const channelId = idFor('channel', folder);
    const viewer = { id, isAdmin: true, allChannels: true };
    const browse = (query: Parameters<typeof diagnostics.channelDiagnostics>[2]) =>
      diagnostics.channelDiagnostics(viewer, channelId, query);
    expect(await browse({ refresh: '1', tab: 'outside', extension: '.txt', status: 'unsupported', page: '2' }))
      .toMatchObject({ displayed: 1, page: 2, pageSize: 40, total: 46, items: expect.arrayContaining([expect.objectContaining({ name: 'ignored.txt' })]) });
    expect(await browse({ tab: 'library' })).toMatchObject({ items: [{ name: 'damaged.mp4', status: 'missing' }], total: 1 });
    expect((await browse({ extension: '.mp4' }))?.items.map(({ status, reason }) => [status, reason]))
      .toEqual([['excluded', 'hiddenWatched'], ['missing', 'missing']]);
    expect((await browse({ extension: '.ts' }))?.items.map(({ name, status, reason }) => [name, status, reason]))
      .toEqual([
        ['too-deep.ts', 'unindexed', 'depth'],
        ['.hidden.ts', 'unindexed', 'hiddenPath'],
        ['new.ts', 'unindexed', 'unknown'],
        ['pending.part.ts', 'pending', 'partial'],
      ]);
  });

  it.skipIf(process.getuid?.() === 0)('records file access errors and preserves an already indexed file', async () => {
    seedLibrary();
    const folder = 'Канал & 世界';
    const file = path.join(mediaRoot, folder, 'Season 01', 'episode.mp4');
    await runScan({ full: true });
    fs.chmodSync(file, 0);
    try {
      await runScan();
      const channelId = idFor('channel', folder);
      const viewer = { id: 802, isAdmin: true, allChannels: true };
      expect(await diagnostics.channelDiagnostics(viewer, channelId, { refresh: '1', q: 'episode.mp4' }))
        .toMatchObject({ items: [{ status: 'access', inLibrary: true }] });
      expect(db.prepare('SELECT kind FROM scan_issues WHERE path = ?').get(file)).toEqual({ kind: 'access' });
      expect(count('videos')).toBe(2);
    } finally {
      fs.chmodSync(file, 0o644);
    }
    await runScan();
    expect(db.prepare('SELECT 1 FROM scan_issues WHERE path = ?').get(file)).toBeUndefined();
  });

  it('rescans one file or one channel and blocks paths and symlinks outside the channel', async () => {
    seedLibrary();
    await runScan({ full: true });
    const folder = 'Канал & 世界';
    const channel = path.join(mediaRoot, folder);
    const channelId = idFor('channel', folder);
    const external = path.join(temporaryRoot, 'outside.ts');
    fs.writeFileSync(external, 'transport fixture outside');
    fs.symlinkSync(external, path.join(channel, 'linked.ts'));
    expect(() => diagnostics.rescanDiagnosticTarget(channelId, '../outside.ts')).toThrow();
    const before = fs.readFileSync(probeCalls, 'utf8');
    expect(await diagnostics.inspectDiagnosticFile(channelId, 'linked.ts')).toMatchObject({
      error: 'Symbolic links are excluded', media: null,
    });
    expect(fs.readFileSync(probeCalls, 'utf8')).toBe(before);
    fs.writeFileSync(path.join(channel, 'one.ts'), 'transport fixture');
    fs.writeFileSync(path.join(channel, 'two.mkv'), 'video fixture');
    expect(diagnostics.rescanDiagnosticTarget(channelId, 'one.ts')).toBe('accepted');
    expect(diagnostics.rescanDiagnosticTarget(channelId)).toBe('busy');
    await waitForScan();
    expect(count('videos')).toBe(3);
    expect(await diagnostics.inspectDiagnosticFile(channelId, 'one.ts')).toMatchObject({ media: { container: 'mpegts' } });
    expect(diagnostics.rescanDiagnosticTarget(channelId)).toBe('accepted');
    await waitForScan();
    expect(count('videos')).toBe(4);
    expect(fs.readFileSync(external, 'utf8')).toBe('transport fixture outside');
  });

  it.runIf(Boolean(realFfmpeg && realFfprobe))('indexes a real MPEG-TS alongside a real same-stem MP4', async () => {
    const dir = path.join(mediaRoot, 'real');
    fs.mkdirSync(dir, { recursive: true });
    config.ffprobe = realFfprobe!;
    const input = ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=25', '-t', '0.48'];
    execFileSync(realFfmpeg!, [...input, '-c:v', 'mpeg2video', '-f', 'mpegts', path.join(dir, 'episode.ts')]);
    execFileSync(realFfmpeg!, [...input, '-c:v', 'mpeg4', path.join(dir, 'episode.mp4')]);
    await runScan({ full: true });
    expect(db.prepare('SELECT container, vcodec FROM videos ORDER BY rel_path').all()).toEqual([
      { container: 'mov,mp4,m4a,3gp,3g2,mj2', vcodec: 'mpeg4' },
      { container: 'mpegts', vcodec: 'mpeg2video' },
    ]);
  });

  it('keeps edited mirrored metadata and relations across rescans and temporary removal', async () => {
    seedLibrary();
    const legacyMirror = path.join(temporaryRoot, 'info', 'Канал & 世界', 'Season 01', 'episode.nfo');
    writeVideoNfo(legacyMirror, {
      title: 'Правка из прежней версии', plot: null, credits: null, aired: null, showTitle: null,
      youtubeId: null, sourceUrl: null, season: null, episode: null,
    });
    await runScan({ full: true });
    const relPath = 'Канал & 世界/Season 01/episode.mp4';
    expect(readVideoNfo(infoNfoPath(mediaRoot, path.join(mediaRoot, relPath)))?.title).toBe('Правка из прежней версии');
    expect(readVideoNfo(legacyMirror)?.title).toBe('Правка из прежней версии');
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

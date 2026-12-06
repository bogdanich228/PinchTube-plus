import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CatalogChannelRow } from './catalog.repository.js';

const databases: Database.Database[] = [];
let temporaryRoot = '';
let closeDatabase: (() => void) | undefined;
let channelRowsFor: (
  database: Database.Database,
  scope: string,
  viewerId: number,
  order: 'name' | 'recent',
) => CatalogChannelRow[];

beforeAll(async () => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pinchtube-catalog-test-'));
  process.env.DATA_DIR = path.join(temporaryRoot, 'data');
  process.env.CACHE_DIR = path.join(temporaryRoot, 'cache');
  process.env.INFO_DIR = path.join(temporaryRoot, 'info');
  const [repository, database] = await Promise.all([
    import('./catalog.repository.js'),
    import('../../db/index.js'),
  ]);
  channelRowsFor = repository.channelRowsFor;
  closeDatabase = () => database.db.close();
});

function fixture(): Database.Database {
  const database = new Database(':memory:');
  databases.push(database);
  database.exec(`
    CREATE TABLE channels (id TEXT PRIMARY KEY, title TEXT NOT NULL, plot TEXT, poster TEXT, banner TEXT, fanart TEXT);
    CREATE TABLE channel_edits (channel_id TEXT PRIMARY KEY, art_version INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE videos (id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, aired INTEGER);
    CREATE TABLE progress (user_id INTEGER NOT NULL, video_id TEXT NOT NULL, watched INTEGER NOT NULL);
    CREATE TABLE user_channels (user_id INTEGER NOT NULL, channel_id TEXT NOT NULL);
  `);
  return database;
}

function addChannel(database: Database.Database, id: string): void {
  database.prepare('INSERT INTO channels (id, title) VALUES (?, ?)').run(id, id);
}

function addVideo(database: Database.Database, id: string, channelId: string): void {
  database.prepare('INSERT INTO videos (id, channel_id, aired) VALUES (?, ?, ?)').run(id, channelId, 1);
}

function setProgress(database: Database.Database, userId: number, videoId: string, watched: boolean): void {
  database.prepare('INSERT INTO progress (user_id, video_id, watched) VALUES (?, ?, ?)').run(userId, videoId, watched ? 1 : 0);
}

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

afterAll(() => {
  closeDatabase?.();
  if (temporaryRoot) fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

describe('channel catalog aggregation', () => {
  it('counts only visible videos that are unwatched for the current user', () => {
    const database = fixture();
    for (const channel of ['empty', 'unseen', 'watched', 'many', 'private']) addChannel(database, channel);

    addVideo(database, 'unseen-video', 'unseen');
    addVideo(database, 'watched-video', 'watched');
    addVideo(database, 'many-no-progress', 'many');
    addVideo(database, 'many-watched', 'many');
    addVideo(database, 'many-unwatched', 'many');
    addVideo(database, 'private-video', 'private');

    setProgress(database, 2, 'unseen-video', true);
    setProgress(database, 1, 'watched-video', true);
    setProgress(database, 1, 'many-watched', true);
    setProgress(database, 1, 'many-unwatched', false);
    database.prepare('INSERT INTO user_channels (user_id, channel_id) VALUES (?, ?)').run(1, 'private');

    const forFirstUser = new Map(channelRowsFor(database, '1 = 1', 1, 'name').map((row) => [row.id, row]));
    expect(forFirstUser.get('empty')).toMatchObject({ video_count: 0, unwatched_count: 0 });
    expect(forFirstUser.get('unseen')).toMatchObject({ video_count: 1, unwatched_count: 1 });
    expect(forFirstUser.get('watched')).toMatchObject({ video_count: 1, unwatched_count: 0 });
    expect(forFirstUser.get('many')).toMatchObject({ video_count: 3, unwatched_count: 2 });

    const forSecondUser = new Map(channelRowsFor(database, '1 = 1', 2, 'name').map((row) => [row.id, row]));
    expect(forSecondUser.get('unseen')).toMatchObject({ video_count: 1, unwatched_count: 0 });
    expect(forSecondUser.get('watched')).toMatchObject({ video_count: 1, unwatched_count: 1 });
    expect(forSecondUser.get('many')).toMatchObject({ video_count: 3, unwatched_count: 3 });

    const restricted = channelRowsFor(
      database,
      'c.id IN (SELECT channel_id FROM user_channels WHERE user_id = @viewerId)',
      1,
      'name',
    );
    expect(restricted).toHaveLength(1);
    expect(restricted[0]).toMatchObject({ id: 'private', video_count: 1, unwatched_count: 1 });
  });
});

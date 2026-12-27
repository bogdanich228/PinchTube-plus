import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let temporaryRoot = '';
let migrateDatabase: (database: Database.Database, databasePath: string) => void;
let schemaVersion = 0;
let schema = '';
let channelEditsTable = '';
let actorsTable = '';
let producersTable = '';
let tagsTable = '';
let scanIssuesTable = '';
let closeApplicationDatabase: (() => void) | undefined;

beforeAll(async () => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pinchtube-migrate-test-'));
  process.env.DATA_DIR = path.join(temporaryRoot, 'application-data');
  process.env.CACHE_DIR = path.join(temporaryRoot, 'cache');
  process.env.INFO_DIR = path.join(temporaryRoot, 'info');
  const [migration, schemaModule, applicationDatabase] = await Promise.all([
    import('./migrate.js'),
    import('./schema.js'),
    import('./index.js'),
  ]);
  migrateDatabase = migration.migrateDatabase;
  schemaVersion = schemaModule.SCHEMA_VERSION;
  schema = schemaModule.SCHEMA;
  channelEditsTable = schemaModule.CHANNEL_EDITS_TABLE;
  actorsTable = schemaModule.ACTORS_TABLE;
  producersTable = schemaModule.PRODUCERS_TABLE;
  tagsTable = schemaModule.TAGS_TABLE;
  scanIssuesTable = schemaModule.SCAN_ISSUES_TABLE;
  closeApplicationDatabase = () => applicationDatabase.db.close();
});

afterAll(() => {
  closeApplicationDatabase?.();
  if (temporaryRoot) fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

function database(name: string): Database.Database {
  return new Database(path.join(temporaryRoot, `${name}.sqlite`));
}

function columns(db: Database.Database, table: string): string[] {
  return (db.pragma(`table_info(${table})`) as { name: string }[]).map((column) => column.name);
}

/**
 * Schemas are derived from the DDL in the corresponding release commits.
 * Only layouts 6--11 are fixture-backed: layouts 1--5 were pre-release and
 * intentionally remain unsupported rather than being reconstructed by guesswork.
 */
function historicSchema(layout: number): string {
  let result = schema.replace(scanIssuesTable, '').replace(', source_url TEXT', '');
  if (layout < 10) result = result.replace(producersTable, '');
  else if (layout < 11) result = result.replace(producersTable, producersTable.replace('image_version INTEGER NOT NULL DEFAULT 0, created_at', 'created_at'));
  if (layout < 9) result = result.replace(tagsTable, '');
  if (layout < 8) result = result.replace(actorsTable, '');
  if (layout < 7) result = result.replace(channelEditsTable, '').replace(', watched_at INTEGER', '');
  return result;
}

function createHistoricDatabase(db: Database.Database, layout: number): void {
  db.exec(historicSchema(layout));
  db.pragma(`user_version = ${layout}`);
}

describe('SQLite migrations', () => {
  it('initialises an empty database with schema, indexes, foreign keys and repeatable migration', () => {
    const db = database('empty');
    try {
      db.pragma('foreign_keys = ON');
      migrateDatabase(db, 'empty.sqlite');

      expect(db.pragma('user_version', { simple: true })).toBe(schemaVersion);
      for (const table of ['users', 'channels', 'videos', 'progress', 'actors', 'producers', 'tags', 'video_actors', 'video_producers', 'video_tags']) {
        expect(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)).toBeTruthy();
      }
      for (const index of ['idx_videos_channel', 'idx_progress_user_updated', 'idx_video_actors_video', 'idx_video_producers_video', 'idx_video_tags_video']) {
        expect(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?").get(index)).toBeTruthy();
      }

      db.prepare('INSERT INTO channels (id, folder, path, title, last_seen) VALUES (?, ?, ?, ?, ?)').run('channel', 'folder', '/media/folder', 'Channel', 1);
      db.prepare('INSERT INTO videos (id, channel_id, path, dir, rel_path, title, added_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run('video', 'channel', '/media/folder/video.mp4', '/media/folder', 'folder/video.mp4', 'Video', 1, 1);
      db.prepare('INSERT INTO actors (id, name, created_at) VALUES (?, ?, ?)').run('actor', 'Actor', 1);
      db.prepare('INSERT INTO video_actors (video_id, actor_id, position) VALUES (?, ?, ?)').run('video', 'actor', 0);

      migrateDatabase(db, 'empty.sqlite');
      expect(db.prepare('SELECT title FROM videos WHERE id = ?').get('video')).toEqual({ title: 'Video' });
      expect(db.prepare('SELECT actor_id FROM video_actors WHERE video_id = ?').get('video')).toEqual({ actor_id: 'actor' });
      expect(() => db.prepare('INSERT INTO video_actors (video_id, actor_id, position) VALUES (?, ?, ?)').run('missing', 'actor', 0)).toThrow();
    } finally {
      db.close();
    }
  });

  for (const layout of [6, 7, 8, 9, 10, 11]) {
    it(`upgrades the historically accurate layout ${layout} fixture to the complete schema`, () => {
      const db = database(`layout-${layout}`);
      try {
        createHistoricDatabase(db, layout);
        if (layout === 6) {
          db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)').run('kept-user', 'hash', 1);
          db.prepare('INSERT INTO progress (user_id, video_id, position, duration, watched, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(1, 'unscanned-video', 10, 20, 0, 1);
        }
        db.prepare('INSERT INTO channels (id, folder, path, title, last_seen) VALUES (?, ?, ?, ?, ?)').run('channel', 'folder', '/media/folder', 'Channel', 1);
        db.prepare('INSERT INTO videos (id, channel_id, path, dir, rel_path, title, added_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run('video', 'channel', '/media/folder/video.mp4', '/media/folder', 'folder/video.mp4', 'Kept title', 1, 1);

        migrateDatabase(db, `layout-${layout}.sqlite`);
        expect(columns(db, 'videos')).toContain('source_url');
        expect(columns(db, 'progress')).toContain('watched_at');
        for (const table of ['channel_edits', 'actors', 'video_actors', 'producers', 'video_producers', 'tags', 'video_tags']) {
          expect(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)).toBeTruthy();
        }
        for (const index of ['idx_video_actors_video', 'idx_video_producers_video', 'idx_video_tags_video']) {
          expect(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?").get(index)).toBeTruthy();
        }
        expect(db.prepare('SELECT title, source_url FROM videos WHERE id = ?').get('video')).toEqual({ title: 'Kept title', source_url: null });
        if (layout === 6) expect(db.prepare('SELECT username FROM users WHERE id = 1').get()).toEqual({ username: 'kept-user' });
        expect(db.pragma('user_version', { simple: true })).toBe(schemaVersion);
        expect(() => migrateDatabase(db, `layout-${layout}.sqlite`)).not.toThrow();
      } finally {
        db.close();
      }
    });
  }

  it('repairs a database incorrectly marked current but missing source_url', () => {
    const db = database('broken-current');
    try {
      createHistoricDatabase(db, 11);
      db.pragma(`user_version = ${schemaVersion}`);
      migrateDatabase(db, 'broken-current.sqlite');
      expect(columns(db, 'videos')).toContain('source_url');
      expect(db.pragma('user_version', { simple: true })).toBe(schemaVersion);
    } finally {
      db.close();
    }
  });

  it('adds diagnostic storage to layout 13 and preserves its catalog', () => {
    const db = database('layout-13');
    try {
      db.exec(schema.replace(scanIssuesTable, ''));
      db.pragma('user_version = 13');
      db.prepare('INSERT INTO channels (id, folder, path, title, last_seen) VALUES (?, ?, ?, ?, ?)')
        .run('channel', 'channel', '/media/channel', 'Kept channel', 7);
      migrateDatabase(db, 'layout-13.sqlite');
      expect(db.pragma('user_version', { simple: true })).toBe(schemaVersion);
      expect(columns(db, 'scan_issues')).toContain('detail');
      expect(db.prepare('SELECT title, last_seen FROM channels WHERE id = ?').get('channel'))
        .toEqual({ title: 'Kept channel', last_seen: 7 });
    } finally {
      db.close();
    }
  });

  it('accepts and validates an already current layout', () => {
    const db = database('current');
    try {
      db.exec(schema);
      db.pragma(`user_version = ${schemaVersion}`);
      expect(() => migrateDatabase(db, 'current.sqlite')).not.toThrow();
    } finally {
      db.close();
    }
  });

  it('does not advance the schema version when a migration transaction fails', () => {
    const db = database('failed-layout-11');
    try {
      createHistoricDatabase(db, 10);
      db.exec('DROP TABLE producers; CREATE TABLE producers (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)');

      expect(() => migrateDatabase(db, 'failed-layout-11.sqlite')).toThrow();
      expect(db.pragma('user_version', { simple: true })).toBe(10);
      expect(columns(db, 'producers')).not.toContain('image_version');
      expect(columns(db, 'scan_issues')).toEqual([]);
    } finally {
      db.close();
    }
  });
});

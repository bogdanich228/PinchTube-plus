import { paths } from '../config.js';
import type Database from 'better-sqlite3';
import { db } from './client.js';
import { ACTORS_TABLE, CHANNEL_EDITS_TABLE, PRODUCERS_TABLE, SCAN_ISSUES_TABLE, SCHEMA, SCHEMA_VERSION, TAGS_TABLE } from './schema.js';

type MigrationLogLevel = 'info' | 'error';

interface MigrationLogger {
  log(level: MigrationLogLevel, event: string, details: Record<string, number | string>): void;
}

const startupLogger: MigrationLogger = {
  log(level, event, details) {
    // Migrations run before Fastify has created its logger. Keep startup
    // diagnostics machine-readable for the container log collector.
    const message = JSON.stringify({ component: 'sqlite-migration', event, ...details });
    if (level === 'error') console.error(message);
    else console.info(message);
  },
};

export function migrate(): void {
  migrateDatabase(db, paths.db, startupLogger);
}

/** Applies the production migration sequence to one SQLite connection. */
export function migrateDatabase(database: Database.Database, databasePath: string, logger?: MigrationLogger): void {
  const current = (database.pragma('user_version', { simple: true }) as number) ?? 0;
  logger?.log('info', 'detected-version', { databasePath, current, target: SCHEMA_VERSION });

  try {
    if (current > SCHEMA_VERSION) throw new Error(`The database in ${databasePath} uses unsupported future layout ${current}.`);

    if (current === 0) {
      if (!isEmptyDatabase(database)) {
        throw new Error(`The database in ${databasePath} has layout 0 but already contains tables; refusing to overwrite an unknown schema.`);
      }
      logger?.log('info', 'migration-required', { databasePath, current, target: SCHEMA_VERSION });
      database.transaction(() => {
        database.exec(SCHEMA);
        assertCurrentSchema(database, databasePath);
        database.pragma(`user_version = ${SCHEMA_VERSION}`);
      })();
      logger?.log('info', 'migration-complete', { databasePath, from: current, to: SCHEMA_VERSION });
      return;
    }

    if (current < 6) {
      throw new Error(`The database in ${databasePath} was made by a pre-release version of PinchTube (layout ${current}) and cannot be upgraded.`);
    }

    const repairNeeded = schemaNeedsRepair(database);
    if (repairNeeded || current !== SCHEMA_VERSION) {
      logger?.log('info', repairNeeded ? 'schema-mismatch-detected' : 'migration-required', { databasePath, current, target: SCHEMA_VERSION });
    }
    database.transaction(() => {
      repairKnownSchema(database, databasePath);
      assertCurrentSchema(database, databasePath);
      // user_version is written only after every DDL operation and validation succeeds.
      database.pragma(`user_version = ${SCHEMA_VERSION}`);
    })();
    if (repairNeeded || current !== SCHEMA_VERSION) {
      logger?.log('info', repairNeeded ? 'repair-migration-complete' : 'migration-complete', { databasePath, from: current, to: SCHEMA_VERSION });
    }
  } catch (error) {
    logger?.log('error', 'migration-failed', { databasePath, current, target: SCHEMA_VERSION });
    throw error;
  }
}

/** Replays the known layout 6–15 additions, guarded by SQLite introspection. */
function repairKnownSchema(database: Database.Database, databasePath: string): void {
  requireTable(database, 'progress', databasePath);
  requireTable(database, 'videos', databasePath);
  addColumnIfMissing(database, 'progress', 'watched_at', 'INTEGER');
  database.exec(CHANNEL_EDITS_TABLE);
  database.exec(ACTORS_TABLE);
  addColumnIfMissing(database, 'actors', 'description', 'TEXT');
  addColumnIfMissing(database, 'actors', 'banner_version', 'INTEGER NOT NULL DEFAULT 0');
  database.exec(PRODUCERS_TABLE);
  addColumnIfMissing(database, 'producers', 'image_version', 'INTEGER NOT NULL DEFAULT 0');
  database.exec(TAGS_TABLE);
  database.exec(SCAN_ISSUES_TABLE);
  addColumnIfMissing(database, 'videos', 'source_url', 'TEXT');
  addColumnIfMissing(database, 'videos', 'short_mode', "TEXT NOT NULL DEFAULT 'auto'");
  database.exec('CREATE INDEX IF NOT EXISTS idx_videos_short_mode ON videos(short_mode)');
}

function schemaNeedsRepair(database: Database.Database): boolean {
  return !hasColumn(database, 'progress', 'watched_at') || !hasColumn(database, 'videos', 'source_url') || !hasColumn(database, 'videos', 'short_mode') ||
    !hasColumn(database, 'actors', 'description') || !hasColumn(database, 'actors', 'banner_version') ||
    !hasColumn(database, 'producers', 'image_version') ||
    ['scan_issues', 'channel_edits', 'actors', 'video_actors', 'producers', 'video_producers', 'tags', 'video_tags'].some((table) => !hasTable(database, table)) ||
    ['idx_scan_issues_channel', 'idx_video_actors_video', 'idx_video_producers_video', 'idx_video_tags_video', 'idx_videos_short_mode'].some((index) => !hasIndex(database, index));
}

function assertCurrentSchema(database: Database.Database, databasePath: string): void {
  const requiredColumns: Record<string, string[]> = {
    scan_issues: ['path', 'channel_id', 'kind', 'detail', 'size', 'mtime', 'directory'],
    progress: ['watched_at'], videos: ['source_url', 'short_mode'], channel_edits: ['channel_id', 'title', 'plot', 'art_version'],
    actors: ['id', 'name', 'description', 'banner_version', 'image_version', 'created_at'], video_actors: ['video_id', 'actor_id', 'position'],
    producers: ['id', 'name', 'image_version', 'created_at'], video_producers: ['video_id', 'producer_id', 'position'],
    tags: ['id', 'name', 'created_at'], video_tags: ['video_id', 'tag_id', 'position'],
  };
  for (const [table, columns] of Object.entries(requiredColumns)) {
    requireTable(database, table, databasePath);
    for (const column of columns) {
      if (!hasColumn(database, table, column)) {
        throw new Error(`The database in ${databasePath} has an unsafe ${table} schema: missing column ${column}.`);
      }
    }
  }
  for (const index of ['idx_scan_issues_channel', 'idx_video_actors_video', 'idx_video_producers_video', 'idx_video_tags_video', 'idx_videos_short_mode']) {
    if (!hasIndex(database, index)) throw new Error(`The database in ${databasePath} has an unsafe schema: missing index ${index}.`);
  }
  for (const [table, primaryKey] of Object.entries({
    channel_edits: ['channel_id'], actors: ['id'], video_actors: ['video_id', 'actor_id'],
    producers: ['id'], video_producers: ['video_id', 'producer_id'], tags: ['id'], video_tags: ['video_id', 'tag_id'],
  })) {
    if (!hasPrimaryKey(database, table, primaryKey)) {
      throw new Error(`The database in ${databasePath} has an unsafe ${table} schema: unexpected primary key.`);
    }
  }
  for (const [table, from, target] of [
    ['video_actors', 'video_id', 'videos'], ['video_actors', 'actor_id', 'actors'],
    ['video_producers', 'video_id', 'videos'], ['video_producers', 'producer_id', 'producers'],
    ['video_tags', 'video_id', 'videos'], ['video_tags', 'tag_id', 'tags'],
  ]) {
    if (!hasForeignKey(database, table, from, target)) {
      throw new Error(`The database in ${databasePath} has an unsafe ${table} schema: missing foreign key ${from}.`);
    }
  }
}

function addColumnIfMissing(database: Database.Database, table: string, column: string, definition: string): void {
  if (!hasColumn(database, table, column)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

function requireTable(database: Database.Database, table: string, databasePath: string): void {
  if (!hasTable(database, table)) throw new Error(`The database in ${databasePath} is missing required table ${table}; automatic repair is unsafe.`);
}

function hasTable(database: Database.Database, table: string): boolean {
  return Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
}

function hasIndex(database: Database.Database, index: string): boolean {
  return Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?").get(index));
}

function hasColumn(database: Database.Database, table: string, column: string): boolean {
  return hasTable(database, table) && (database.pragma(`table_info(${table})`) as { name: string }[]).some((entry) => entry.name === column);
}

function hasPrimaryKey(database: Database.Database, table: string, columns: string[]): boolean {
  const primaryKey = (database.pragma(`table_info(${table})`) as { name: string; pk: number }[])
    .filter((column) => column.pk > 0)
    .sort((left, right) => left.pk - right.pk)
    .map((column) => column.name);
  return primaryKey.length === columns.length && primaryKey.every((column, index) => column === columns[index]);
}

function hasForeignKey(database: Database.Database, table: string, from: string, target: string): boolean {
  return (database.pragma(`foreign_key_list(${table})`) as { from: string; table: string }[])
    .some((foreignKey) => foreignKey.from === from && foreignKey.table === target);
}

function isEmptyDatabase(database: Database.Database): boolean {
  return !database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get();
}

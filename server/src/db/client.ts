import Database from 'better-sqlite3';
import { ensureDirs, paths } from '../config.js';

ensureDirs();

export const db = new Database(paths.db);

db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');

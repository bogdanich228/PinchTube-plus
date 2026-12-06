import { db } from '../../db/index.js';

export function readGlobalSettings(): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('app') as
    | { value: string }
    | undefined;
  return row?.value;
}

export function readUserSettings(userId: number): string | null | undefined {
  const row = db.prepare('SELECT settings FROM users WHERE id = ?').get(userId) as
    | { settings: string | null }
    | undefined;
  return row?.settings;
}

export function saveUserSettings(userId: number, settings: string): void {
  db.prepare('UPDATE users SET settings = ? WHERE id = ?').run(settings, userId);
}

export function saveGlobalSettings(settings: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run('app', settings);
}

import { db } from '../../db/index.js';

export interface UserRow {
  id: number; username: string; password_hash: string; is_admin: number; all_channels: number;
  totp_enabled: number; totp_secret: string | null; totp_recovery: string | null;
  totp_last_step: number | null; created_at: number; last_active: number | null;
}

export function userCount(): number { return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n; }
export function adminCount(): number { return (db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get() as { n: number }).n; }
export function createUser(username: string, passwordHash: string, createdAt: number, admin: boolean): number { return Number(db.prepare('INSERT INTO users (username, password_hash, created_at, is_admin) VALUES (?, ?, ?, ?)').run(username, passwordHash, createdAt, admin ? 1 : 0).lastInsertRowid); }
export function findUser(username: string): UserRow | undefined { return db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined; }
export function getUser(id: number): UserRow | undefined { return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined; }
export function changePassword(id: number, passwordHash: string): void { db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, id); }
export function createSession(tokenHash: string, userId: number, createdAt: number, expiresAt: number, userAgent: string | null): void { db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)').run(tokenHash, userId, createdAt, expiresAt, userAgent); }
export function updateLastActive(id: number, at: number): void { db.prepare('UPDATE users SET last_active = ? WHERE id = ?').run(at, id); }
export function deleteSession(tokenHash: string): void { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash); }
export function deleteUserSessions(userId: number): void { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId); }
export function sessionUser(tokenHash: string): (UserRow & { th: string; exp: number }) | undefined { return db.prepare('SELECT s.token_hash AS th, s.expires_at AS exp, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').get(tokenHash) as (UserRow & { th: string; exp: number }) | undefined; }
export function pruneSessions(before: number): void { db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(before); }
export function saveTotpSecret(userId: number, secret: string): void { db.prepare('UPDATE users SET totp_secret = ?, totp_last_step = NULL WHERE id = ?').run(secret, userId); }
export function enableTotp(userId: number, step: number, recovery: string): void { db.prepare('UPDATE users SET totp_enabled = 1, totp_last_step = ?, totp_recovery = ? WHERE id = ?').run(step, recovery, userId); }
export function disableTotp(userId: number): void { db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_recovery = NULL, totp_last_step = NULL WHERE id = ?').run(userId); }
export function saveTotpStep(userId: number, step: number): void { db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, userId); }
export function saveRecoveryCodes(userId: number, recovery: string): void { db.prepare('UPDATE users SET totp_recovery = ? WHERE id = ?').run(recovery, userId); }

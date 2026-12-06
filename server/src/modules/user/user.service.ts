import { allChannelNames } from '../catalog/catalog.service.js';
import * as repository from './user.repository.js';

function knownChannelIds(ids: unknown): string[] { if (!Array.isArray(ids)) return []; const known = new Set(allChannelNames().map((channel) => channel.id)); return ids.map(String).filter((id) => known.has(id)); }
export function listUsers() { return repository.listUsers().map((row) => ({ id: row.id, username: row.username, isAdmin: row.is_admin === 1, allChannels: row.all_channels === 1, channels: row.all_channels === 1 ? [] : repository.channelsOf(row.id), twoFactor: row.totp_enabled === 1, createdAt: row.created_at, lastActive: row.last_active })); }
export function restrictNewUser(userId: number, ids: unknown): void { repository.configureCreatedUser(userId, knownChannelIds(ids)); }
export function updateUserData(userId: number, patch: { username?: string; isAdmin?: boolean; allChannels?: boolean; channels?: unknown; resetTwoFactor?: boolean }): void {
  const { channels, ...rest } = patch;
  repository.updateUser(userId, { ...rest, ...(Array.isArray(channels) ? { channels: knownChannelIds(channels) } : {}) });
}
export const deleteUserData = repository.deleteUser;

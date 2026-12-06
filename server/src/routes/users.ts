/*
 * routes/users.ts — the API an administrator uses to manage accounts.
 *
 *   GET    /api/users        every account, plus every channel (for the access picker)
 *   POST   /api/users        create an account
 *   PATCH  /api/users/:id    rename, change password, admin rights, channel
 *                            access, reset two-factor, or sign out everywhere
 *   DELETE /api/users/:id    delete an account and everything that is theirs
 * Used by the Users section of the Settings page
 * (web/src/features/auth/UsersPanel.tsx). Username and password rules are
 * shared with routes/auth.ts; the account basics are in auth.ts.
 */

import type { FastifyInstance } from 'fastify';
import { adminCount, changePassword, createUser, destroyUserSessions, findUserRow, getUserRow } from '../auth.js';
import { forgetUserSettings } from '../modules/settings/settings.service.js';
import { allChannelNames } from '../modules/catalog/catalog.service.js';
import { deleteUserData, listUsers, restrictNewUser, updateUserData } from '../modules/user/user.service.js';
import { passwordProblem, usernameProblem } from './auth.js';

type JsonObject = Record<string, unknown>;
interface UserIdParams { id: string; }

function parseJsonObject(value: unknown): JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
}

function parseUserId(value: string): number | null {
  const id = Number.parseInt(value, 10);
  return Number.isSafeInteger(id) ? id : null;
}

/**
 * Account management. Every route here is for administrators only, and the
 * server always keeps at least one administrator: the last one can be neither
 * demoted nor deleted.
 */
export function registerUserRoutes(app: FastifyInstance): void {
  const adminOnly = { config: { admin: true } };

  app.get('/api/users', adminOnly, async () => ({ items: listUsers(), channels: allChannelNames() }));

  // Create an account, optionally limited to some channels.
  app.post<{ Body: unknown }>('/api/users', adminOnly, async (request, reply) => {
    const body = parseJsonObject(request.body);
    const problem = usernameProblem(body.username) ?? passwordProblem(body.password);
    if (problem) return reply.code(400).send({ error: problem });
    const username = String(body.username).trim();
    if (findUserRow(username)) return reply.code(409).send({ error: 'That username is taken' });

    const user = createUser(username, String(body.password), body.isAdmin === true);
    if (body.allChannels === false) {
      restrictNewUser(user.id, body.channels);
    }
    request.log.info(`"${request.user!.username}" created the account "${username}"`);
    return { items: listUsers() };
  });

  // Change an account. Everything is checked first, then applied together.
  app.patch<{ Params: UserIdParams; Body: unknown }>('/api/users/:id', adminOnly, async (request, reply) => {
    const id = parseUserId(request.params.id);
    const body = parseJsonObject(request.body);
    const target = id === null ? undefined : getUserRow(id);
    if (!target) return reply.code(404).send({ error: 'No such user' });

    if (body.username !== undefined) {
      const problem = usernameProblem(body.username);
      if (problem) return reply.code(400).send({ error: problem });
      const username = String(body.username).trim();
      const clash = findUserRow(username);
      if (clash && clash.id !== id) return reply.code(409).send({ error: 'That username is taken' });
    }
    if (body.password !== undefined) {
      const problem = passwordProblem(body.password);
      if (problem) return reply.code(400).send({ error: problem });
    }
    if (body.isAdmin === false && target.is_admin === 1 && adminCount() <= 1) {
      return reply.code(400).send({ error: 'There has to be at least one administrator' });
    }

    updateUserData(target.id, { username: body.username === undefined ? undefined : String(body.username).trim(), isAdmin: typeof body.isAdmin === 'boolean' ? body.isAdmin : undefined, allChannels: typeof body.allChannels === 'boolean' ? body.allChannels : undefined, channels: body.channels, resetTwoFactor: body.resetTwoFactor === true });

    // A new password signs the account out everywhere — which, when an
    // administrator resets their own, includes this device.
    if (body.password !== undefined) changePassword(target.id, String(body.password));
    if (body.signOut === true) destroyUserSessions(target.id);
    forgetUserSettings(target.id);
    request.log.info(`"${request.user!.username}" changed the account "${target.username}"`);
    return { items: listUsers() };
  });

  // Delete an account (never your own, never the last admin).
  app.delete<{ Params: UserIdParams }>('/api/users/:id', adminOnly, async (request, reply) => {
    const id = parseUserId(request.params.id);
    const target = id === null ? undefined : getUserRow(id);
    if (!target) return reply.code(404).send({ error: 'No such user' });
    if (target.id === request.user!.id) {
      return reply.code(400).send({ error: 'You cannot delete your own account — ask another administrator' });
    }
    if (target.is_admin === 1 && adminCount() <= 1) {
      return reply.code(400).send({ error: 'There has to be at least one administrator' });
    }
    // Sessions, progress, queue, playlists and channel grants all cascade.
    deleteUserData(target.id);
    forgetUserSettings(target.id);
    request.log.info(`"${request.user!.username}" deleted the account "${target.username}"`);
    return { items: listUsers() };
  });
}

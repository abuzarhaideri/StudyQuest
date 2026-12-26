import {
  DisplayNamePatch,
  FriendRequest,
  type AccountResponse,
  type UserSearchResponse,
} from '@studyquest/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { rateLimit } from '../middleware/rateLimit.ts';
import { validate } from '../middleware/validation.ts';
import {
  deleteAccount,
  findByUsername,
  updateDisplayName,
} from '../services/userService.ts';
import type { AppEnv } from '../types/env.ts';
import { clearCsrfCookie, clearSessionCookie } from '../utils/cookies.ts';

const UserSearchQuery = z.object({ q: FriendRequest.shape.username });

export const usersRouter = new Hono<AppEnv>()
  .patch('/me', rateLimit('write'), validate('json', DisplayNamePatch), async (c) => {
    const user = c.get('user');
    const { displayName } = c.req.valid('json');
    await updateDisplayName(c.env.DB, user.id, displayName);
    return c.json<AccountResponse>({ user: { ...user, displayName } });
  })
  .delete('/me', rateLimit('write'), async (c) => {
    await deleteAccount(c.env.DB, c.get('user').id);
    clearSessionCookie(c);
    clearCsrfCookie(c);
    return c.body(null, 204);
  })
  .get('/search', rateLimit('read'), validate('query', UserSearchQuery), async (c) => {
    const user = await findByUsername(c.env.DB, c.req.valid('query').q);
    return c.json<UserSearchResponse>({ users: user ? [user] : [] });
  });

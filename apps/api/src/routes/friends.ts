import {
  FriendRequest,
  type FriendRequestResponse,
  type FriendRequestsResponse,
  type FriendsResponse,
} from '@studyquest/shared';
import { Hono } from 'hono';
import { rateLimit } from '../middleware/rateLimit.ts';
import { validate } from '../middleware/validation.ts';
import {
  acceptRequest,
  deleteRequest,
  listFriends,
  listRequests,
  removeFriend,
  sendRequest,
} from '../services/friendService.ts';
import type { AppEnv } from '../types/env.ts';

/** Mounted at /v1/friends behind requireAuth. */
export const friendsRouter = new Hono<AppEnv>()
  .get('/', rateLimit('read'), async (c) => {
    const friends = await listFriends(c.env.DB, c.get('user').id);
    return c.json<FriendsResponse>({ friends });
  })
  .get('/requests', rateLimit('read'), async (c) => {
    const requests = await listRequests(c.env.DB, c.get('user').id);
    return c.json<FriendRequestsResponse>(requests);
  })
  .post('/requests', rateLimit('write'), validate('json', FriendRequest), async (c) => {
    const { username } = c.req.valid('json');
    const result = await sendRequest(c.env.DB, c.get('user'), username, c.get('now')());
    return c.json<FriendRequestResponse>(result, 201);
  })
  .post(
    '/requests/:username/accept',
    rateLimit('write'),
    validate('param', FriendRequest),
    async (c) => {
      const { username } = c.req.valid('param');
      const result = await acceptRequest(c.env.DB, c.get('user').id, username);
      return c.json<FriendRequestResponse>(result);
    },
  )
  .post(
    '/requests/:username/decline',
    rateLimit('write'),
    validate('param', FriendRequest),
    async (c) => {
      await deleteRequest(c.env.DB, c.get('user').id, c.req.valid('param').username);
      return c.body(null, 204);
    },
  )
  .delete(
    '/:username',
    rateLimit('write'),
    validate('param', FriendRequest),
    async (c) => {
      await removeFriend(c.env.DB, c.get('user').id, c.req.valid('param').username);
      return c.body(null, 204);
    },
  );

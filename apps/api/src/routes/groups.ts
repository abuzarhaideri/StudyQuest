import {
  FriendRequest,
  GroupCreate,
  GroupJoin,
  type GroupDetailResponse,
  type GroupsResponse,
} from '@studyquest/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { rateLimit } from '../middleware/rateLimit.ts';
import { validate } from '../middleware/validation.ts';
import {
  createGroup,
  deleteGroup,
  getGroup,
  joinGroup,
  listGroups,
  removeMember,
  rotateJoinCode,
} from '../services/groupService.ts';
import type { AppEnv } from '../types/env.ts';

const MemberParams = z.object({
  id: z.string(),
  username: FriendRequest.shape.username,
});

/** Mounted at /v1/groups behind requireAuth. */
export const groupsRouter = new Hono<AppEnv>()
  .post('/', rateLimit('write'), validate('json', GroupCreate), async (c) => {
    const { name } = c.req.valid('json');
    const detail = await createGroup(c.env.DB, c.get('user').id, name, c.get('now')());
    return c.json<GroupDetailResponse>(detail, 201);
  })
  .get('/', rateLimit('read'), async (c) => {
    const groups = await listGroups(c.env.DB, c.get('user').id);
    return c.json<GroupsResponse>({ groups });
  })
  .post('/join', rateLimit('join'), validate('json', GroupJoin), async (c) => {
    const { joinCode } = c.req.valid('json');
    const detail = await joinGroup(c.env.DB, c.get('user').id, joinCode, c.get('now')());
    return c.json<GroupDetailResponse>(detail);
  })
  .get('/:id', rateLimit('read'), async (c) => {
    const detail = await getGroup(c.env.DB, c.get('user').id, c.req.param('id'));
    return c.json<GroupDetailResponse>(detail);
  })
  .delete('/:id', rateLimit('write'), async (c) => {
    await deleteGroup(c.env.DB, c.get('user').id, c.req.param('id'));
    return c.body(null, 204);
  })
  .post('/:id/join-code', rateLimit('write'), async (c) => {
    const detail = await rotateJoinCode(c.env.DB, c.get('user').id, c.req.param('id'));
    return c.json<GroupDetailResponse>(detail);
  })
  .delete(
    '/:id/members/:username',
    rateLimit('write'),
    validate('param', MemberParams),
    async (c) => {
      const { id, username } = c.req.valid('param');
      await removeMember(c.env.DB, c.get('user'), id, username);
      return c.body(null, 204);
    },
  );

import {
  LeaderboardQuery,
  type LeaderboardEntry,
  type LeaderboardResponse,
} from '@studyquest/shared';
import { Hono } from 'hono';
import { rateLimit } from '../middleware/rateLimit.ts';
import { validate } from '../middleware/validation.ts';
import {
  friendsLeaderboard,
  globalLeaderboard,
  groupLeaderboard,
} from '../services/leaderboardService.ts';
import type { AppEnv } from '../types/env.ts';

function selfReported(entries: LeaderboardEntry[]): LeaderboardResponse {
  return { entries, selfReported: true };
}

/** Mounted at /v1/leaderboard behind requireAuth. */
export const leaderboardRouter = new Hono<AppEnv>()
  .get('/global', rateLimit('read'), validate('query', LeaderboardQuery), async (c) =>
    c.json(
      selfReported(
        await globalLeaderboard(c.env.DB, c.req.valid('query'), c.get('now')()),
      ),
    ),
  )
  .get('/friends', rateLimit('read'), async (c) =>
    c.json(
      selfReported(await friendsLeaderboard(c.env.DB, c.get('user').id, c.get('now')())),
    ),
  )
  .get('/group/:id', rateLimit('read'), async (c) =>
    c.json(
      selfReported(
        await groupLeaderboard(
          c.env.DB,
          c.req.param('id'),
          c.get('user').id,
          c.get('now')(),
        ),
      ),
    ),
  );

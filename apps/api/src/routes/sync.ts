import { DailySummaryRequest, type SummaryResponse } from '@studyquest/shared';
import { Hono } from 'hono';
import { rateLimit } from '../middleware/rateLimit.ts';
import { validate } from '../middleware/validation.ts';
import { submitSummary } from '../services/summaryService.ts';
import type { AppEnv } from '../types/env.ts';

/** Mounted at /v1/sync behind requireAuth. */
export const syncRouter = new Hono<AppEnv>().post(
  '/summary',
  rateLimit('sync'),
  validate('json', DailySummaryRequest, 'INVALID_SUMMARY'),
  async (c) =>
    c.json<SummaryResponse>(
      await submitSummary(
        c.env.DB,
        c.get('user').id,
        c.req.valid('json'),
        c.get('now')(),
      ),
    ),
);

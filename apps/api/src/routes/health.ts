import { Hono } from 'hono';
import type { AppEnv } from '../types/env.ts';
import { ApiError } from '../utils/errors.ts';
import { queryFirst } from '../utils/sql.ts';

/** Public liveness probe: 200 when D1 answers, otherwise 503. */
export const healthRouter = new Hono<AppEnv>().get('/', async (c) => {
  try {
    await queryFirst(c.env.DB, 'SELECT 1', []);
  } catch {
    throw new ApiError('SERVICE_UNAVAILABLE');
  }
  return c.json({ status: 'ok' });
});

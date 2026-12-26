import { Hono } from 'hono';
import { requireAuth } from './middleware/auth.ts';
import { bodyLimit } from './middleware/bodyLimit.ts';
import { cors } from './middleware/cors.ts';
import { csrf } from './middleware/csrf.ts';
import { handleError, handleNotFound } from './middleware/errorHandler.ts';
import { authRouter, publicAuthRouter } from './routes/auth.ts';
import { friendsRouter } from './routes/friends.ts';
import { groupsRouter } from './routes/groups.ts';
import { healthRouter } from './routes/health.ts';
import { leaderboardRouter } from './routes/leaderboard.ts';
import { syncRouter } from './routes/sync.ts';
import { usersRouter } from './routes/users.ts';
import type { AppEnv } from './types/env.ts';
import { ApiError } from './utils/errors.ts';

export function createApp({ now = Date.now }: { now?: () => number } = {}) {
  const app = new Hono<AppEnv>();
  app.onError(handleError);
  app.notFound(handleNotFound);

  app.use(async (c, next) => {
    c.set('now', now);
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
  });
  app.use(cors);
  app.use(csrf);
  app.use(bodyLimit);

  app.route('/health', healthRouter);

  const v1 = new Hono<AppEnv>();
  v1.use(async (c, next) => {
    if (!c.env.DB) throw new ApiError('SERVICE_UNAVAILABLE');
    return next();
  });
  v1.route('/auth', publicAuthRouter);
  // Order is the guarantee: everything registered below this line needs a session.
  v1.use(requireAuth);
  v1.route('/auth', authRouter);
  v1.route('/users', usersRouter);
  v1.route('/friends', friendsRouter);
  v1.route('/groups', groupsRouter);
  v1.route('/sync', syncRouter);
  v1.route('/leaderboard', leaderboardRouter);
  app.route('/v1', v1);

  return app;
}

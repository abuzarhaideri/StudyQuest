import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types/env.ts';
import { ApiError } from '../utils/errors.ts';

function isAllowedOrigin(origin: string, allowlist: string | undefined): boolean {
  return (allowlist ?? '').split(',').some((entry) => entry.trim() === origin);
}

/**
 * Accepts the API's own origin, which serves the web app, and an exact allowlist. This is
 * also the Origin half of the CSRF defence: a request carrying any other Origin is refused
 * before it reaches a route.
 * Requests without an Origin are not cross-site browser writes and pass through.
 */
export const cors: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header('Origin');
  if (origin === undefined) {
    await next();
    c.res.headers.append('Vary', 'Origin');
    return;
  }
  const isOwn = origin === new URL(c.req.url).origin;
  if (!isOwn && (origin === '' || !isAllowedOrigin(origin, c.env.ALLOWED_ORIGINS))) {
    throw new ApiError('FORBIDDEN', { message: 'Origin not allowed.' });
  }

  if (c.req.method === 'OPTIONS') {
    c.res = new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE',
        'Access-Control-Allow-Headers': 'Content-Type, X-CSRF-Token',
        'Access-Control-Max-Age': '86400',
      },
    });
  } else {
    // Errors thrown further in are already turned into c.res here, so they get
    // the headers too and the browser lets the page read the error body.
    await next();
  }

  c.res.headers.set('Access-Control-Allow-Origin', origin);
  c.res.headers.set('Access-Control-Allow-Credentials', 'true');
  c.res.headers.set('Access-Control-Expose-Headers', 'Retry-After');
  c.res.headers.append('Vary', 'Origin');
};

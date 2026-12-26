import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types/env.ts';
import { ApiError } from '../utils/errors.ts';

const WINDOW_SECONDS = 60;

/**
 * The network an address belongs to. One IPv6 connection usually owns a whole /64, so
 * counting single addresses would limit nobody.
 */
export function networkOf(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const last = tail ? tail.split(':') : [];
    while (groups.length + last.length < 8) groups.push('0');
    groups.push(...last);
  }
  const network = groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, ''));
  return `${network.join(':')}::/64`;
}

function ipKey(c: Context<AppEnv>): string {
  return `ip:${networkOf(c.req.header('CF-Connecting-IP') ?? 'unknown')}`;
}

/** The signed-in user, or the IP on routes that run without authentication. */
function callerKey(c: Context<AppEnv>): string {
  const user: AppEnv['Variables']['user'] | undefined = c.get('user');
  return user ? `user:${user.id}` : ipKey(c);
}

/** Limits themselves live in wrangler.toml. Every listed key must be under its limit. */
const POLICIES = {
  auth: { binding: 'RL_AUTH', keys: [ipKey], failOpen: false },
  join: { binding: 'RL_JOIN', keys: [ipKey, callerKey], failOpen: false },
  write: { binding: 'RL_WRITE', keys: [callerKey], failOpen: false },
  sync: { binding: 'RL_SYNC', keys: [ipKey, callerKey], failOpen: false },
  read: { binding: 'RL_READ', keys: [callerKey], failOpen: true },
} as const;

export type RateLimitPolicy = keyof typeof POLICIES;

/** Put this first on every route: `router.post('/', rateLimit('write'), ...)`. */
export function rateLimit(policy: RateLimitPolicy): MiddlewareHandler<AppEnv> {
  const { binding, keys, failOpen } = POLICIES[policy];

  return async (c, next) => {
    let allowed: boolean;
    try {
      const limiter = c.env[binding];
      if (!limiter) throw new Error('binding missing');
      const outcomes = await Promise.all(
        keys.map((key) => limiter.limit({ key: key(c) })),
      );
      allowed = outcomes.every((outcome) => outcome.success);
    } catch {
      console.error(
        `[rateLimit] ${binding} unavailable, failing ${failOpen ? 'open' : 'closed'}`,
      );
      if (!failOpen) {
        throw new ApiError('SERVICE_UNAVAILABLE', { retryAfterSeconds: WINDOW_SECONDS });
      }
      allowed = true;
    }
    if (!allowed) {
      throw new ApiError('RATE_LIMITED', { retryAfterSeconds: WINDOW_SECONDS });
    }
    return next();
  };
}

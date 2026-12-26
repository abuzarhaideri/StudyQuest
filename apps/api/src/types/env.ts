import type { D1Database, RateLimit } from '@cloudflare/workers-types/experimental';
import type { Account } from '@studyquest/shared';

/**
 * Worker bindings. Everything except DB is optional because a misconfigured
 * deployment really can lack it, and the code must then fail in a defined way.
 */
export interface Env {
  DB: D1Database;
  RL_AUTH?: RateLimit;
  RL_JOIN?: RateLimit;
  RL_WRITE?: RateLimit;
  RL_SYNC?: RateLimit;
  RL_READ?: RateLimit;
  /** Signs CSRF tokens. Set with `wrangler secret put SESSION_SECRET`. */
  SESSION_SECRET?: string;
  /**
   * Part of every stored password hash. Set with `wrangler secret put PASSWORD_SECRET`
   * and keep a copy: if it changes or gets lost, nobody can sign in any more.
   */
  PASSWORD_SECRET?: string;
  /**
   * Comma-separated exact origins allowed to call the API besides its own, for
   * development. In production the web app is served from the API's own origin.
   */
  ALLOWED_ORIGINS?: string;
  /** Only the exact value 'development' drops the Secure cookie flag. */
  ENVIRONMENT?: string;
}

/** Hono generics for every router in the app. */
export interface AppEnv {
  Bindings: Env;
  Variables: {
    /** Current UTC epoch ms. Use this instead of Date.now() so tests control time. */
    now: () => number;
    /** The signed-in user. Set for every route mounted behind requireAuth. */
    user: Account;
  };
}

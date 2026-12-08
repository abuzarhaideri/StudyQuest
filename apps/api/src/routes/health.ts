/**
 * Health check route — public, no auth required.
 *
 * GET /health
 *
 * Verifies the D1 binding is available.
 * - If DB is present: responds 200 { ok: true, db: 'connected' }
 * - If DB is absent:  responds 503 { ok: false, code: 'DB_UNAVAILABLE' }
 *
 * Fail-closed on DB unavailability (task 5.1 security invariant 5).
 */
import { Hono } from 'hono';
import type { Env } from '../types/env.ts';

export const healthRouter = new Hono<{ Bindings: Env }>();

healthRouter.get('/', async (c) => {
  if (!c.env.DB) {
    return c.json(
      { ok: false as const, code: 'DB_UNAVAILABLE' },
      503,
    );
  }

  // Lightweight probe: `1` is a D1-safe constant-expression query.
  try {
    await c.env.DB.prepare('SELECT 1').first();
  } catch {
    return c.json(
      { ok: false as const, code: 'DB_UNAVAILABLE' },
      503,
    );
  }

  return c.json({ ok: true as const, db: 'connected' as const }, 200);
});

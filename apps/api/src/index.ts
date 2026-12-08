/**
 * StudyQuest API — Hono app on Cloudflare Workers (task 5.1).
 *
 * Middleware chain: CORS → CSRF → global error handler.
 * Routes: /health (public), /v1 (authenticated, future routes).
 *
 * Requirements: 13.3–13.6, 15.1.
 * Design: §Backend structure, §Security Design, §API Contracts.
 *
 * Security invariants upheld here:
 *   1. ALLOWED_ORIGINS read from env — never hardcoded.
 *   2. CSRF check on all mutating methods.
 *   3. SESSION_SECRET only used server-side, never sent to client.
 *   4. No SQL string interpolation — all SQL goes through utils/sql.ts.
 *   5. Health route returns 503 when DB binding is absent (fail-closed).
 */
import { Hono } from 'hono';
import { corsMiddleware } from './middleware/cors.ts';
import { csrfMiddleware } from './middleware/csrf.ts';
import { globalErrorHandler } from './middleware/errorHandler.ts';
import { healthRouter } from './routes/health.ts';
import type { Env } from './types/env.ts';

const app = new Hono<{ Bindings: Env }>();

// Global middleware — order matters: CORS before CSRF so preflight
// OPTIONS requests can be answered before the CSRF check runs.
app.use('*', corsMiddleware);
app.use('*', csrfMiddleware);

// Global error handler — catches unhandled throws from routes/middleware.
app.onError(globalErrorHandler);

// Public routes.
app.route('/health', healthRouter);

// /v1 — authenticated feature routes (tasks 5.3+).
// Mounted here so the prefix is established; routes added per task.
const v1 = new Hono<{ Bindings: Env }>();
app.route('/v1', v1);

// Cloudflare Workers default export.
export default { fetch: app.fetch };

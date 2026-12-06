# StudyQuest

A local-first study tracking and productivity PWA for students and friends. Personal study data (sessions, subjects, topics, notes, exams, analytics) lives exclusively in IndexedDB on the device; Cloudflare D1 holds only accounts, authentication sessions, friendships, groups, memberships and minimal self-reported daily summaries.

## Repository Layout

```
apps/web       — Next.js frontend (App Router, src/ layout)
apps/api       — Hono API on Cloudflare Workers (D1, Zod validation)
packages/shared — shared TypeScript types, constants, Zod schemas
database/migrations — D1 SQL migrations (ordered)
tests/         — unit, integration, e2e test suites
docs/          — development plan, status, architecture, deployment
```

## Getting Started

```bash
npm install
npm run typecheck
```

See `docs/DEVELOPMENT_PLAN.md`, `docs/ARCHITECTURE.md` and `docs/DEPLOYMENT.md` for details.

Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_BASE_URL` for local development against a running API.

## Status

Project is in Phase 1 (Project Foundation). See `docs/DEVELOPMENT_STATUS.md`.

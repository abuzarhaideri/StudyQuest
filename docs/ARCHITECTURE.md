# Architecture — StudyQuest

## Overview

Modular monorepo:

- **apps/web** — Next.js (App Router) + React + TypeScript + Tailwind. All personal study data in IndexedDB via Dexie.js repositories (`lib/db/`). Pure calculation modules in `lib/calculations/`. Typed API client in `lib/api/`.
- **apps/api** — Hono on Cloudflare Workers. Zod request validation, auth middleware, CSRF protection, rate limiting, parameterized SQL against Cloudflare D1.
- **packages/shared** — TypeScript types, constants and Zod schemas shared by web and API.
- **database/migrations** — ordered D1 SQL migrations.

## Data Boundary (privacy-critical)

- **IndexedDB (private, on-device only):** study sessions, subjects, topics, notes, checkpoints, exams, preferences, timer state, detailed analytics, sync queue.
- **Cloudflare D1 (shared):** users, auth sessions, friendships, groups, memberships, minimal daily summaries, XP ledger. Nothing else. No table for study sessions, subjects, topics, notes, checkpoints, exams or analytics may ever exist in D1.

The only study-derived data leaving the device is the minimal daily summary `{local date, timezone id, total minutes}`; XP and streaks are computed server-side from these summaries.

See the spec design document for the full component, data-model and calculation design.

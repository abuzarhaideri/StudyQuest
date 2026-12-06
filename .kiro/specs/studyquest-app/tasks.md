# Implementation Plan — StudyQuest

## Overview

Phased, independently verifiable implementation of the local-first StudyQuest spec. The local study experience (Phases 1–4) is fully usable before any cloud feature (Phases 5–6) is built. Private study records stay in IndexedDB forever; D1 receives only users, auth sessions, friendships, groups, memberships, self-reported daily summaries `{day, tz, minutes}` and the server-computed XP ledger. Every task lists its requirement traceability and completion criteria; property tasks P1–P13 map one-to-one to design Correctness Properties. Deployment work is separated and gated on explicit user approval.

Conventions: task IDs `PHASE.N`. A task is complete only when its stated criteria are actually verified (tests run, build passes) — never marked done ahead of that. Tasks tagged **[manual]** need user action (accounts, credentials, approvals) and cannot be finished by the agent alone.

## Tasks

### Phase 1 — Project Foundation

- [x] 1.1 Create monorepo scaffold: root `package.json` with npm workspaces (`apps/web`, `apps/api`, `packages/shared`), `apps/web`, `apps/api`, `packages/shared`, `database/migrations`, `tests/{unit,integration,e2e}`, `docs/`, `.gitignore`, `.env.example` (API base URL placeholder, no secrets). Files: root `package.json`, `tsconfig.base.json` (strict, no `any`). _Requirements: 13.2, 13.11_ — done when `npm install` and `tsc --noEmit` succeed at the scaffold level.
- [x] 1.2 Configure Next.js + TypeScript + Tailwind in `apps/web` (App Router, `src/` layout per structure steering, strict TS, Tailwind with light/dark tokens). Files: `apps/web/{package.json,next.config.ts,tailwind.config.ts,tsconfig.json}`. _Requirements: 13.2, 13.8_ — done when `npm run build` in `apps/web` produces a clean production build.
- [x] 1.3 Create shared package `packages/shared`: `constants/` (`QUALIFYING_MINUTES=360`, `XP_PER_QUALIFYING_DAY=10`, `STREAK_BONUS_XP=50`, `STREAK_BONUS_INTERVAL_DAYS=7`, `TIMER_PRESETS=[30,45,60,90]`), `types/` (DTOs, leaderboard entry, daily summary), `schemas/` (Zod request schemas incl. `DailySummaryRequest` — no `xp`/`streak` fields). Files: `packages/shared/src/**`. _Requirements: 8.6, 9.1, 13.3, 14.7_ — done when both apps import it and `tsc` passes.
- [x] 1.4 Set up Vitest, Playwright and lint/format tooling: root `vitest.config.ts`, `playwright.config.ts`, ESLint + Prettier configs, npm scripts (`lint`, `typecheck`, `test:unit`, `test:e2e`, `build`). Files: root configs, `tests/{unit,integration,e2e}` with one smoke test each. _Requirements: 13.2, 16.6_ — done when `npm run lint && npm run typecheck && npm run test:unit` all pass on the smoke tests.
- [x] 1.5 Verify and record the Cloudflare Next.js hosting route (checks `@opennextjs/cloudflare` vs `@cloudflare/next-on-pages` compatibility with the pinned Next.js version; record choice and fallback in `docs/DEPLOYMENT.md` skeleton). **[manual-assisted]** — done when the adapter choice is documented with the version matrix consulted. _Requirements: 13.11, structure §12_

## Phase 2 — Local Database

- [-] 2.1 Initialize Dexie in `apps/web/src/lib/db/` (database init, version-1 schema: subjects, topics, sessions, exams, preferences, timerState, syncQueue with the exact indexes from design §3.1). Files: `lib/db/{db.ts,schema.ts}`. _Requirements: 3.1, 4.1, 4.4, 14.1_ — done when a fresh open creates all stores and the Dexie version check passes.
- [ ] 2.2 Write migration path tests (v0 → v1) against `fake-indexeddb`, plus seed/upgrade helpers. Files: `tests/integration/db-migrations.test.ts`. _Requirements: 16.2_ — done when migration tests run green.
- [ ] 2.3 Implement `SessionRepo` (add with immutable `tz`/`dayLocal` derivation, update, remove, byDay, byRange, `findConflicts` overlap query, atomic writes). Files: `lib/db/sessions.ts`. _Requirements: 3.1, 3.3–3.6, 3.8_ — done when repository integration tests pass.
- [ ] 2.4 Implement `SubjectRepo`/`TopicRepo` including `deleteWithSnapshots` (snapshot names onto sessions, null refs, delete entity, transactional) and duplicate-name rejection. Files: `lib/db/{subjects.ts,topics.ts}`. _Requirements: 4.1–4.3, 4.9, 4.10_ — done when deletion-policy integration tests pass (history preserved, no broken refs).
- [ ] 2.5 Implement `ExamRepo`, `PreferencesRepo`, `TimerStateRepo`, `SyncQueueRepo` (queue stores `{day, tz, minutes}` only). Files: `lib/db/{exams.ts,preferences.ts,timerState.ts,syncQueue.ts}`. _Requirements: 6.1, 11.1, 11.3, 8.6, 15.4_ — done when CRUD tests pass for each.
- [ ] 2.6 Full local-persistence integration test suite (create/update/delete cycles, quota/corruption error paths surfaced, not swallowed). Files: `tests/integration/db-repositories.test.ts`. _Requirements: 3.6, 15.5, 16.2_ — done when suite is green.

## Phase 3 — Core Study Features

- [ ] 3.1 Implement pure calculation modules in `apps/web/src/lib/calculations/`: `mergedIntervals`, `fragments` (local-midnight split per Day Identity Policy), `dailyTotals` (fragment-based, de-overlapped), `localDayOf`, and the day-adjacency helper (`startUtc(B,tzB) <= endUtc(A,tzA)`). Files: `lib/calculations/{intervals.ts,dailyTotals.ts,dayPolicy.ts}`. _Requirements: 3.3, 3.10, 3.11, 3.12_ — done when Property 6 (round trip + midnight fragment split + tz-change immutability) and overlap-merge unit tests pass.
- [ ] 3.2 Implement focus-timer state reducer (idle/running/paused/completed; timestamp math, pause/resume target-end extension, reset) and persistence via `TimerStateRepo`; exactly-once completion transaction. Files: `features/focus/timerReducer.ts`, `lib/db/timer completion` path. _Requirements: 5.1–5.8_ — done when Property 7 and Property 8 tests pass and corrupted-record discard works.
- [ ] 3.3 Build manual session entry UI (validation incl. overlap rejection with conflict message) and session list with date/subject filters. Files: `features/study/**`, `app/(routes)`. _Requirements: 3.1, 3.2, 3.5, 3.8_ — done when Playwright can create, filter, edit and delete sessions (e2e 11.1 dependency).
- [ ] 3.4 Build subject and topic management UI (CRUD, confirmation dialogs for destructive deletes, notes). Files: `features/subjects/**`. _Requirements: 4.1–4.4, 4.7, 4.9_ — done when e2e can create subject/topic and detached history still renders.
- [ ] 3.5 Build checkpoint UI: four independent toggles per topic, per-subject progress ratios. Files: `features/subjects/checkpoints/**`. _Requirements: 4.5, 4.6, 4.8_ — done when Property 10 (independence) passes against the repository and the UI reflects ratios.
- [ ] 3.6 Build focus timer UI (preset selection, countdown from timestamps, pause/resume/reset, completion flow, restore after reload). Files: `features/focus/**`. _Requirements: 5.1–5.8_ — done when e2e reload-mid-run and closed-browser-late completion both yield exactly one session.
- [ ] 3.7 Build exam management UI (future-date validation, countdown with date-fns, past-exam state). Files: `features/exams/**`. _Requirements: 6.1–6.6_ — done when create/edit/delete and dashboard countdown update e2e passes.
- [ ] 3.8 Build dashboard (today's minutes + 360-min progress, 7-day bars, current streak, XP, next exam; loading/empty/error states, recompute from history). Files: `features/dashboard/**`. _Requirements: 2.1–2.6_ — done when e2e verifies values from seeded sessions and empty/error states render.

## Phase 4 — Gamification and Analytics

- [ ] 4.1 Implement qualifying-day, day-XP and total-XP modules (`isQualifyingDay`, `xpForDay`, `totalXpForHistory`). Files: `lib/calculations/{qualifyingDays.ts,xp.ts}`. _Requirements: 8.1, 8.2_ — done when Properties 1 and 2 pass (fast-check, ≥100 runs).
- [ ] 4.2 Implement `computeStreaks` (current from trailing run, longest from full history, milestone bonuses `floor(run/7) × 50`) using the Day Identity Policy adjacency rule; streak reset on gaps. Files: `lib/calculations/streaks.ts`. _Requirements: 8.3–8.5, 8.13_ — done when Properties 3, 4 and 5 pass, including generated timezone-change and DST-boundary day sequences (adjacent-days-continue, gapped-days-break, no double-counted days).
- [ ] 4.3 Implement sync-queue computation: per-local-day minutes from **fragment totals** (de-overlapped, midnight-split), each entry `{day, tz, minutes}` with the day's recorded tz, capped 0–1440, >1440 flagged for analytics sanity indicator. Files: `lib/calculations/syncSummary.ts`, `features/gamification/**`. _Requirements: 3.7, 8.6, 3.10_ — done when unit tests confirm queue entries match fragment daily totals, a midnight-crossing session contributes to two distinct day entries, and entries contain no other fields.
- [ ] 4.4 Build analytics views: daily/weekly charts, per-subject minutes, checkpoint completion, sanity flags. Files: `features/analytics/**`, `components/charts/**` (Recharts). _Requirements: 7.1, 7.2, 7.5, 7.6, 7.7_ — done when charts render from seeded local data in light/dark and empty range shows the empty state.
- [ ] 4.5 Implement CSV export (documented column schema, browser-only generation and download). Files: `lib/calculations/csvExport.ts`. _Requirements: 7.3, 7.4_ — done when Property 13 (round trip) passes.

## Phase 5 — Backend and Authentication

- [ ] 5.1 Scaffold Hono app with middleware stack (Zod validation, error envelope, CSRF double-submit + Origin check, explicit CORS allowlist) and parameterized D1 helper; `wrangler.toml` with `DB` (D1) and `RATE_LIMIT` (Workers Rate Limiting binding) via env only; security-sensitive routes fail closed (503) if the binding is unavailable, read-only leaderboard fails open with alert. Files: `apps/api/src/{index.ts,middleware/*,utils/sql.ts}`, `apps/api/wrangler.toml`. _Requirements: 13.3–13.6, 15.1_ — done when a health route passes integration tests, fail-closed behavior is tested, and no SQL string interpolation exists (grep check).
- [ ] 5.2 Write D1 migrations `0001_initial.sql`, `0002_social.sql`, `0003_leaderboard.sql` exactly per design §3.2 (permitted tables only; `daily_summaries` has no XP/streak columns) **with full FK integrity**: friendships reference users with `ON DELETE CASCADE` and the `user_id_a < user_id_b` check, groups.owner cascades on account deletion, xp_ledger `UNIQUE (user_id, day, kind)`. Files: `database/migrations/*.sql`. _Requirements: 14.2, 1.10_ — done when `wrangler d1 migrations apply --local` succeeds and a schema test asserts the exact table list plus FK/unique-constraint behavior (cascade and duplicate-ledger rejection).
- [ ] 5.3 Implement auth service and routes (register with unique-username check, PBKDF2/Argon2 hashing, login issuing hashed-token sessions, HttpOnly/Secure/SameSite cookies, logout, `GET /auth/me`). Files: `apps/api/src/{services/authService.ts,routes/auth.ts}`. _Requirements: 1.1–1.6, 1.8_ — done when integration tests cover happy path, username-taken (1.2) and invalid-credentials generic error (1.5).
- [ ] 5.4 Implement profile endpoints (display-name update, account deletion removing all cloud rows: auth sessions, friendships, summaries, ledger, memberships **and owned groups via cascade**) and exact-username search. Files: `routes/users.ts`, `services/userService.ts`. _Requirements: 1.7, 1.10, 14.6_ — done when integration tests verify full cascade deletion (including a group the user owned and its memberships) and post-deletion 401.
- [ ] 5.5 Build frontend `ApiClient` (typed, CSRF header, error normalization to typed codes, 401 → login redirect) and auth UI (register/login/logout) with local-mode fallback. Files: `apps/web/src/lib/api/**`, `features/authentication/**`. _Requirements: 1.9, 15.1–15.3_ — done when unauthenticated cloud views prompt login and local features keep working (e2e).
- [ ] 5.6 API integration test suite for auth and profiles (miniflare D1 harness). Files: `tests/integration/api-auth.test.ts`. _Requirements: 16.3, 16.6_ — done when suite green, including rate-limit 429 case.

## Phase 6 — Groups and Leaderboards

- [ ] 6.1 Implement friends service and routes (request, accept/decline, list, remove; ordered-pair storage). Files: `apps/api/src/{services/friendService.ts,routes/friends.ts}`. _Requirements: 9.6, 9.7_ — done when the full friend flow passes integration tests.
- [ ] 6.2 Implement groups service and routes (create with CSPRNG base32 join code, join, member removal, delete, membership/ownership authorization). Files: `services/groupService.ts`, `routes/groups.ts`. _Requirements: 10.1–10.6_ — done when join-code happy/invalid paths and owner-removal pass integration tests.
- [ ] 6.3 Implement `summaryService.submitSummary`: Zod validation (0–1440, valid date + IANA tz), upsert by `(user_id, day)` last-submission-wins, full XP-ledger/streak recompute in one transaction, 20/UTC-day submission cap. Files: `services/summaryService.ts`, `routes/sync.ts`. _Requirements: 8.7–8.10, 14.7_ — done when Properties 11 and 12 pass against the D1 harness (idempotence, downward correction, no double XP).
- [ ] 6.4 Implement leaderboard service and routes (global/friends/group; public fields only; XP desc, streak desc, username asc; `selfReported: true` marker). Files: `services/leaderboardService.ts`, `routes/leaderboard.ts`. _Requirements: 9.1–9.5, 14.5_ — done when the response-shape privacy test asserts the exact key set and 401 for unauthenticated access.
- [ ] 6.5 Build frontend cloud features: leaderboard views (self-reported label), groups UI, friends UI, sync-queue drain (online/visibilitychange, backoff). Files: `features/{leaderboard,groups}/**`, `lib/api/sync.ts`. _Requirements: 8.11, 9.1–9.4, 10.4, 12.8, 15.4_ — done when e2e login → leaderboard and group-join flows pass and retries never duplicate D1 rows.
- [ ] 6.6 API integration suite for groups/leaderboards/summary (rate limiting on join and leaderboard, timezone-change summary identity per the Day Identity Policy — distinct local dates across timezones are never merged, gaps break streaks — DST-boundary adjacency, abuse limits, ledger uniqueness). Files: `tests/integration/api-social.test.ts`. _Requirements: 8.10, 8.13, 9.8, 10.7, 16.3_ — done when suite green.

## Phase 7 — PWA and Interface Completion

- [ ] 7.1 Responsive layout pass across all routes (360 px → desktop), shared UI components, loading/empty/error states everywhere. Files: `components/{ui,layout}/**`. _Requirements: 13.8, 2.3–2.5, 7.5_ — done when responsive spot-checks pass in Playwright viewport matrix.
- [ ] 7.2 Theme management (light/dark/system persisted in IndexedDB, live system-theme updates, charts readable in both). Files: `features/settings/**`, `styles/**`. _Requirements: 11.1, 11.2, 7.6_ — done when theme persists across reload and system switch updates without reload.
- [ ] 7.3 Settings completion: default timer, data export shortcut, local-data deletion with confirmation (cloud untouched), sign-out to local mode. Files: `features/settings/**`. _Requirements: 11.3–11.5_ — done when e2e verifies deletion clears chosen data and account remains.
- [ ] 7.4 Service worker and manifest: precached shell, versioned caches, offline fallback, no caching of authenticated/mutating responses, safe update prompt. Files: `apps/web/public/{manifest.json,sw.js}`, `lib/pwa/**`. _Requirements: 12.1, 12.2, 12.5–12.7_ — done when audit confirms installability and authenticated responses absent from caches.
- [ ] 7.5 Offline support: connectivity indicator, cloud features disabled/queued offline, local features fully usable offline, sync resumes on reconnect. Files: `hooks/useOnline.ts`, `lib/api/sync.ts`. _Requirements: 12.3, 12.4, 12.8, 15.4_ — done when offline e2e (11.4) passes.

## Phase 8 — Verification and Deployment Preparation

- [ ] 8.1 Complete unit suite audit: every calculation module, timer reducer, CSV, Zod schemas; all Properties 1–13 present with ≥100 fast-check iterations. Files: `tests/unit/**`, `tests/unit/properties/**`. _Requirements: 16.1, 16.5_ — done when `npm run test:unit` is green and a coverage check confirms every calculation module is exercised.
- [ ] 8.2 Complete API integration suite (auth, friends, groups, summary limits/corrections, leaderboard privacy, rate limiting). Files: `tests/integration/**`. _Requirements: 16.3_ — done when full run is green in CI.
- [ ] 8.3 Playwright e2e: session logging, timer-to-one-session (incl. reload), checkpoint independence, offline dashboard, login → leaderboard. Files: `tests/e2e/**`. _Requirements: 16.4_ — done when all five flows pass headless.
- [ ] 8.4 Security and privacy review checklist (executed, not just written): no private record types in any D1 table or API response; public-field serializers only; parameterized SQL; cookies HttpOnly/Secure/SameSite; CSRF on all non-GET; secrets only in Wrangler config; no secrets/tokens/private data in logs. Files: `docs/` review record. _Requirements: 14.1–14.7, 13.4, 13.6, 13.10_ — done when each checklist line is verified with a concrete check and the results recorded.
- [ ] 8.5 Accessibility checks: keyboard operability and WCAG 2.1 AA contrast on all interactive elements (axe-core in Playwright + manual screen-reader pass). Files: `tests/e2e/a11y.spec.ts`. _Requirements: 13.7_ — done when automated scan is clean and the manual pass is documented.
- [ ] 8.6 Full release gate: lint, `tsc --noEmit` (all workspaces), unit + integration + e2e runs, production builds for web and api. _Requirements: 13.9, 16.6, 16.7_ — done when every command exits 0 and results are recorded in `docs/DEVELOPMENT_STATUS.md`.
- [ ] 8.7 Write deployment documentation: Pages/Workers/D1 architecture, chosen Next.js adapter and fallback, migration commands, secrets setup, preview vs production. Files: `docs/DEPLOYMENT.md`, `README.md` setup. _Requirements: 13.11_ — done when a developer can follow it to local parity (`wrangler dev` + local D1) without undocumented steps.
- [ ] 8.8 **[manual]** User-provisioned Cloudflare resources: account, D1 database ID, KV namespace, secrets (`wrangler secret put`). No credentials or database IDs hardcoded; all in Wrangler env config. _Requirements: 13.10, tech §11_ — done when the user confirms resources exist and config references env only.
- [ ] 8.9 **[manual, requires explicit approval]** Deploy to Cloudflare (Pages + Workers + `d1 migrations apply` on the remote database) and smoke-test production. No paid infrastructure or deployment without user approval. _Requirements: 13.9, tech §11_ — done only after explicit approval, successful production smoke test, and status recorded in `docs/DEVELOPMENT_STATUS.md`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["1.5", "2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "2.5"] },
    { "id": 4, "tasks": ["2.6", "3.1"] },
    { "id": 5, "tasks": ["3.2", "3.4", "4.1", "4.2"] },
    { "id": 6, "tasks": ["3.3", "3.5", "3.6", "3.7", "4.3", "4.4", "4.5"] },
    { "id": 7, "tasks": ["3.8", "5.1", "5.2"] },
    { "id": 8, "tasks": ["5.3", "5.4"] },
    { "id": 9, "tasks": ["5.5", "5.6", "6.1", "6.2"] },
    { "id": 10, "tasks": ["6.3", "6.4"] },
    { "id": 11, "tasks": ["6.5", "6.6", "7.1", "7.2"] },
    { "id": 12, "tasks": ["7.3", "7.4", "7.5"] },
    { "id": 13, "tasks": ["8.1", "8.2", "8.3", "8.4", "8.5"] },
    { "id": 14, "tasks": ["8.6", "8.7"] },
    { "id": 15, "tasks": ["8.8", "8.9"] }
  ]
}
```

Key dependencies beyond the waves: 3.3–3.8 need 2.3–2.5 and 3.1; 4.3 needs 4.1; 6.3–6.4 need 5.3 (auth) and 5.2 (schema); 6.5 needs 5.5; 7.4–7.5 need the route set from Phase 3–6 to define cache rules; 8.x verify everything from their phase; 8.9 depends on 8.8 and explicit user approval.

## Notes

- Property tasks: 3.1→P6, 3.2→P7/P8, 3.5→P10, 4.1→P1/P2, 4.2→P3/P4/P5, 4.5→P13, 6.3→P11/P12; use fast-check, ≥100 iterations.
- Local development runs entirely on `wrangler dev` with local D1; nothing in Phases 1–7 requires Cloudflare credentials.
- The D1 schema is frozen by design §3.2; any new cloud table is a privacy-boundary violation requiring a new spec decision.

# Development Status — StudyQuest

**As of 2026-12-27: phases 1 to 8 are built and tested, and the site is online at https://studyquest.letsstudy.workers.dev.** The current results are in the [last section](#checks-before-the-first-deployment); the sections before it are the record of earlier phases and describe files as they were then.

## Phase 1 — Foundation

### Completed

- **Task 1.1 — Monorepo scaffold** (Requirements 13.2, 13.11)
  - Root `package.json` with npm workspaces (`apps/web`, `apps/api`, `packages/shared`).
  - `tsconfig.base.json` — strict TypeScript, `noImplicitAny`, no `any` in scaffold code.
  - Workspace skeletons: `apps/web`, `apps/api`, `packages/shared` with minimal TS entries.
  - `database/migrations/`, `tests/{unit,integration,e2e}/`, `docs/`, `apps/web/public/icons/`.
  - `.gitignore`, `.env.example` (API base URL placeholder only, no secrets).
  - Documentation stubs: README, DEVELOPMENT_PLAN, DEVELOPMENT_STATUS, ARCHITECTURE, DEPLOYMENT, AGENTS.

- **Task 1.2 — Next.js + TypeScript + Tailwind in `apps/web`** (Requirements 13.2, 13.8)
  - Next.js 15 (App Router, `src/` layout), React 18, strict TypeScript (extends `tsconfig.base.json`), Tailwind CSS 3.4.
  - `tailwind.config.ts`: class-based dark mode, CSS-variable design tokens for light/dark themes (system preference resolved via `matchMedia` + `dark` class, implemented in the theme-management task).
  - `src/app/{layout.tsx,page.tsx}` minimal app shell; `src/styles/globals.css` Tailwind entry with light/dark token sets; placeholder `src/index.ts` removed.
  - `next.config.ts` kept compatible with the `@opennextjs/cloudflare` adapter route (default `.next` output, no `standalone`); no Cloudflare resources created (adapter decision to be finalized and recorded in task 1.5).
  - Dependencies: `next`, `react`, `react-dom`, `lucide-react`; dev: `tailwindcss`, `postcss`, `autoprefixer`, `@types/{react,react-dom,node}`.

### Verification Results

| Check                | Command                         | Result                                                             |
| -------------------- | ------------------------------- | ------------------------------------------------------------------ |
| Dependencies install | `npm install`                   | pass                                                               |
| TypeScript check     | `npm run typecheck`             | pass                                                               |
| Web production build | `npm run build` (in `apps/web`) | pass — static routes `/` and `/_not-found` generated, clean exit 0 |

### Next

- 1.3 Shared package (constants, types, Zod schemas)
- 1.4 Vitest, Playwright, lint tooling

- **Task 1.3 — Shared package `@studyquest/shared`** (Requirements 8.6, 9.1, 13.3, 14.7)
  - `packages/shared/src/constants/`: `QUALIFYING_MINUTES=360`, `XP_PER_QUALIFYING_DAY=10`, `STREAK_BONUS_XP=50`, `STREAK_BONUS_INTERVAL_DAYS=7`, `TIMER_PRESETS=[30,45,60,90]`, plus `MAX_DAILY_MINUTES=1440`, `MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY=20`, `API_BASE_PATH="/v1"`.
  - `packages/shared/src/types/`: `UserPublic`, `LeaderboardEntry` (rank, displayName, username, xp, currentStreak only), `LeaderboardResponse` (self-reported marker), `DailySummary` (day, tz, minutes only), `SummaryResponse`, `ApiErrorBody`.
  - `packages/shared/src/schemas/`: Zod schemas `RegisterRequest`, `LoginRequest`, `DisplayNamePatch`, `DailySummaryRequest` (day/tz/minutes only — **no xp or streak field anywhere**), `GroupCreate`, `GroupJoin`, `FriendRequest`; runtime dependency `zod` added to the shared package.
  - Barrel export via `src/index.ts`; package.json `main`/`types`/`exports` point at the TS source entry.
  - Import proof: `apps/web/src/app/page.tsx` imports constants + `DailySummaryRequest` type; `apps/api/src/index.ts` imports constants + `DailySummary`/`LeaderboardEntry` types and a public-fields `toLeaderboardEntry` serializer placeholder.
  - Privacy boundary held: every client-submitted schema contains only approved fields; XP/streak exist only in server-response types.

### Verification Results (task 1.3)

| Check                        | Command                         | Result                                            |
| ---------------------------- | ------------------------------- | ------------------------------------------------- |
| Dependencies install (zod)   | `npm install` (root)            | pass, exit 0                                      |
| Typecheck (shared, api, web) | `npm run typecheck` (root)      | pass, exit 0                                      |
| Web production build         | `npm run build` (in `apps/web`) | pass, exit 0, static routes `/` and `/_not-found` |

- **Task 1.4 — Vitest, Playwright, lint/format tooling** (Requirements 13.2, 16.6)
  - Root `vitest.config.ts`: runs `tests/unit/**` and `tests/integration/**` in node environment; aliases `@studyquest/shared` to its TS source entry.
  - Root `playwright.config.ts`: `tests/e2e`, `webServer` starts `npm run dev --workspace @studyquest/web` on `http://localhost:3000`.
  - ESLint 9 flat config (`eslint.config.mjs`) with `typescript-eslint` recommended + `eslint-config-prettier`; `no-explicit-any` set to error; generated/`next-env.d.ts` ignored.
  - Prettier (`.prettierrc.json`, `.prettierignore`); repo formatted once so `format:check` is clean.
  - `tsconfig.tests.json` (strict, extends base) covers `tests/**`, `vitest.config.ts`, `playwright.config.ts` and is part of `npm run typecheck`.
  - Root scripts: `lint`, `format`, `format:check`, `typecheck`, `test:unit`, `test:integration`, `test:unit:integration`, `test:e2e`, `build` (web workspace).
  - Dev deps added at root: `vitest@3.2.7`, `@playwright/test`, `eslint@9`, `typescript-eslint@8`, `prettier@3`, `eslint-config-prettier`.
  - Smoke tests: `tests/unit/shared-constants.test.ts` (5 asserts incl. QUALIFYING_MINUTES === 360), `tests/integration/shared-schemas.test.ts` (4 Zod round-trip/rejection asserts), `tests/e2e/home-page.spec.ts` (home page renders).

### Verification Results (task 1.4)

| Check                               | Command                         | Result                                                  |
| ----------------------------------- | ------------------------------- | ------------------------------------------------------- |
| Lint                                | `npm run lint`                  | pass, exit 0, 0 problems                                |
| Typecheck (shared, api, web, tests) | `npm run typecheck`             | pass, exit 0                                            |
| Unit smoke                          | `npm run test:unit`             | pass — 5/5 tests                                        |
| Integration smoke                   | `npm run test:integration`      | pass — 4/4 tests                                        |
| Combined                            | `npm run test:unit:integration` | pass — 9/9 tests                                        |
| E2e smoke                           | `npm run test:e2e`              | pass — 1/1 (Chromium headless, dev server auto-started) |
| Format                              | `npm run format:check`          | pass, all files formatted                               |
| Web build                           | `npm run build`                 | pass, exit 0, static routes `/` and `/_not-found`       |

- **Task 1.5 — Cloudflare Next.js hosting route verification** (Requirements 13.11, structure §12) — _manual-assisted research, no adapter installed, nothing deployed_
  - Installed versions confirmed: `next@15.5.29` (declared `^15.1.0`), `react@18.3.1`, `react-dom@18.3.1`, `typescript@5.9.3`; wrangler not yet installed.
  - `@opennextjs/cloudflare@1.20.20` peer range (`next: >=15.5.29 <16 || >=16.4.5`, `wrangler: ^4.148.0`) — installed Next.js 15.5.29 satisfies it exactly.
  - Options evaluated: vinext (Cloudflare's new default recommendation but **beta**, compatibility gaps, `cf` CLI toolchain — not adopted), `@opennextjs/cloudflare` (**chosen** — matches design Key Decision 5), static export (viable **fallback**; StudyQuest needs no frontend SSR since the API is a separate Hono Worker), `@cloudflare/next-on-pages` (**deprecated/archived — rejected**).
  - Full version matrix, rationale, risks, decision rule and source URLs recorded in `docs/DEPLOYMENT.md`.
  - No change to design.md required: the evidence supports its `@opennextjs/cloudflare` assumption. The only new information is Cloudflare's vinext push, documented as a future re-evaluation item, not a design change.

### Verification Results (task 1.5)

| Check      | Command             | Result                   |
| ---------- | ------------------- | ------------------------ |
| Lint       | `npm run lint`      | pass, exit 0, 0 problems |
| Typecheck  | `npm run typecheck` | pass, exit 0             |
| Unit tests | `npm run test:unit` | pass — 5/5 tests         |

### Next

- Phase 2 (local database) — completed below.

## Phase 2 — Local Database (complete)

All Phase 2 tasks (2.1–2.6) were implemented and verified as one approved batch.
All personal study records remain exclusively in IndexedDB; the sync queue stores
only `{dayLocal, tz, minutes}` plus delivery bookkeeping (privacy boundary held).

### Completed

- **Task 2.1 — Dexie initialization and version-1 schema** (Requirements 3.1, 4.1, 4.4, 14.1)
  - `apps/web/src/lib/db/schema.ts`: record types (`Subject`, `Topic` with four independent checkpoints, `StudySession`, `Exam`, `Preferences`, `TimerState`, `SyncQueueRecord`) and `SCHEMA_V1` with the exact design §3.1 store strings (`&name` unique subject names, `&[subjectId+name]` compound-unique topics, `[dayLocal+subjectId]` session compound index).
  - `apps/web/src/lib/db/db.ts`: `StudyQuestDatabase extends Dexie`, version 1, injectable IndexedDB options for tests, `openDatabase()` helper, lazy `getDb()` production singleton (no IndexedDB touch at import time, SSR-safe).
  - Supporting modules: `dayKey.ts` (timezone-aware `localDayOf`, `todayLocal`, day-key validation; `TimezoneValidationError` is a `RepositoryError` with code `VALIDATION`), `errors.ts` (typed `RepositoryError` with codes, `DuplicateNameError`, `SessionOverlapError`), `index.ts` barrel so components never touch Dexie directly.
  - Dependencies added: `dexie@^4.4.7`, `date-fns@^4` (apps/web), `fake-indexeddb@^6` (root dev).

- **Task 2.2 — Migration path tests + seed/upgrade helpers** (Requirement 16.2)
  - `tests/integration/db-migrations.test.ts` (5 tests): fresh (v0, absent) DB opens at verno 1 with all seven stores; live index verification (`&name` and `&[subjectId+name]` uniqueness, `[dayLocal+subjectId]` query); seeded data survives close/reopen; legacy-layout → upgraded-schema drill where the upgrade transaction derives missing immutable `tz`/`dayLocal` fields and post-upgrade repositories write fresh records.
  - `apps/web/src/lib/db/seed.ts`: `seedDatabase()` helper; `tests/integration/helpers/testDb.ts`: uniquely-named fake-indexeddb databases and reopen helper.

- **Task 2.3 — SessionRepo** (Requirements 3.1, 3.3–3.6, 3.8)
  - `apps/web/src/lib/db/sessions.ts`: `addSession` (derives and immutably stores `tz`/`dayLocal` per Day Identity Policy; validates duration > 0, ISO start, subject/topic existence and topic∈subject), `updateSession` (re-derives day key only on deliberate start-time edits, auto-snapshots names before nulling refs, re-checks overlap excluding self), `removeSession`, `sessionsByDay`, `sessionsByRange` (inclusive day bounds + subject filter), `findConflicts` (UTC-interval overlap; touching intervals are not conflicts). All writes are Dexie `rw` transactions.

- **Task 2.4 — SubjectRepo / TopicRepo with deletion policy** (Requirements 4.1–4.3, 4.9, 4.10)
  - `subjects.ts`: `addSubject` (empty/whitespace, hex-color and duplicate-name rejection), `updateSubject` (rename with duplicate guard), `deleteSubjectWithSnapshots` — one transaction: snapshot each topic's name onto its sessions, snapshot subject name onto its sessions, null all refs, detach exams (with snapshot) and live timer refs, delete topics then subject. Sessions are never deleted.
  - `topics.ts`: `addTopic` (per-subject unique name), `updateTopic` (name/note), `toggleCheckpoint` (single independent flag), `deleteTopicWithSnapshots` (snapshot + null refs on affected sessions, subject and siblings intact), `checkpointRatios` (per-checkpoint and overall completion, 4.8).

- **Task 2.5 — Exam / Preferences / TimerState / SyncQueue repos** (Requirements 6.1, 11.1, 11.3, 8.6, 15.4)
  - `exams.ts`: future real-calendar-date validation (date-fns `isValid` + strict `YYYY-MM-DD`), add/update/remove, `upcomingExams` vs `pastExams` split (6.4 — past exams kept, never auto-deleted), auto-snapshot on subject detach.
  - `preferences.ts`: default singleton (`system`/30/null), validated patches (theme ∈ {light,dark,system}, timer ∈ presets, IANA tz check).
  - `timerState.ts`: timestamp-based singleton (start/pausedAt/targetEnd/completedSessionId), ISO normalization on patch, structural validation; corrupt records are discarded (removed, `get` returns null) instead of producing a bogus session (15.6).
  - `syncQueue.ts`: keyed by local day; entries contain ONLY `{dayLocal, tz, minutes}` + `{status, syncedAt, attempts}`; minutes strictly 0–1440 integer; correction of a synced day re-pends it (8.8); `markSynced`, `recordAttempt`, `removeEntry`, `clearSynced`.

- **Task 2.6 — Full local-persistence integration suite** (Requirements 3.6, 15.5, 16.2)
  - `tests/integration/db-repositories.test.ts` (26 tests): create/update/delete cycles for every repository; immutable `tz`/`dayLocal` (Asia/Karachi midnight-crossing case: 20:30Z → day 2024-01-16); overlap rejection with conflicting session id; touching intervals accepted; deletion-policy tests (history preserved, name snapshots, null refs, subject/topic/exam/timer detachment, sibling survival); exam date validation incl. `2020-02-30`; preferences validation; corrupt timer record discard; sync-queue field-set and upsert/correction/attempt flows; quota-failure propagation (never swallowed) and mid-transaction failure rollback (no partial writes).

### Verification Results (Phase 2, run 2025-01 build)

| Check                               | Command                    | Result                                                               |
| ----------------------------------- | -------------------------- | -------------------------------------------------------------------- |
| Lint                                | `npm run lint`             | pass — 0 problems                                                    |
| Typecheck (shared, api, web, tests) | `npm run typecheck`        | pass — exit 0                                                        |
| Unit tests                          | `npm run test:unit`        | pass — 5/5                                                           |
| Integration tests                   | `npm run test:integration` | pass — 35/35 (db-migrations 5, db-repositories 26, shared-schemas 4) |
| Full vitest run                     | `npx vitest run`           | pass — 40/40, no unhandled rejections                                |
| Web production build                | `npm run build`            | pass — exit 0, static routes `/` and `/_not-found`                   |

No Cloudflare resources created or deployed. No D1 migrations touched (Phase 5+).

### Next

- 3.1 Pure calculation modules (intervals, daily totals, day policy)

## Phase 3–4 Calculation & Timer Batch (Tasks 3.1, 3.2, 4.1, 4.2 — complete)

All four tasks were implemented and verified as one approved batch.
All modules are pure (no Dexie, no browser APIs in the calculation files).
Only `timerReducer.ts` has an I/O layer (`persistTimerState` / `restoreTimerState`)
that delegates exclusively to `lib/db/timerState.ts`.

### Completed

- **Task 3.1 — Pure calculation modules** (Requirements 3.3, 3.10, 3.11, 3.12)
  - `apps/web/src/lib/calculations/intervals.ts`: `mergedIntervals(intervals): Interval[]` — sorts, sweeps and merges overlapping `[startMs, endMs)` intervals; zero-length / inverted intervals are dropped; pure, no mutations.
  - `apps/web/src/lib/calculations/dayPolicy.ts`: `localDayOf(utcMs, tz): string` (YYYY-MM-DD via `Intl.DateTimeFormat`), `dayStartUtcMs` / `dayEndUtcMs` (binary-search to find true UTC-ms of local midnight), `nextDayKey` (UTC-safe +1 day arithmetic), `daysAdjacent(dayA, tzA, dayB, tzB): boolean` (Day Identity Policy rule 3: `startUtc(B, tzB) <= endUtc(A, tzA)`).
  - `apps/web/src/lib/calculations/dailyTotals.ts`: `fragments(session): DayFragment[]` (splits one session at local-midnight boundaries in its stored tz; sum of fragment minutes == session duration); `dailyTotals(sessions, tz?): Map<dayKey, minutes>` (merge overlapping UTC intervals first, then split at midnights — de-overlapped, no minute counted twice).

- **Task 4.1 — Qualifying-day and XP modules** (Requirements 8.1, 8.2)
  - `apps/web/src/lib/calculations/qualifyingDays.ts`: `isQualifyingDay(minutes): boolean` (>= QUALIFYING_MINUTES = 360), `qualifyingDaysFromHistory(map): Set<dayKey>`.
  - `apps/web/src/lib/calculations/xp.ts`: `xpForDay(minutes): 0 | 10`, `totalXpForHistory(map, streakBonuses): number`.

- **Task 4.2 — Streak calculation module** (Requirements 8.3–8.5, 8.13)
  - `apps/web/src/lib/calculations/streaks.ts`: `computeStreaks(qualifyingDays, referenceDay): { current, longest, milestoneBonus }`.
    - `current`: backward walk from referenceDay through consecutive qualifying days.
    - `longest`: scans all runs across full history via sorted key enumeration (never derived from `current`).
    - `milestoneBonus`: `floor(current / 7) * 50`.
    - Two keys are consecutive iff the second equals `nextCalendarDay(first)` (UTC arithmetic, no host timezone interference).

- **Task 3.2 — Focus-timer pure reducer and persistence path** (Requirements 5.1–5.8)
  - `apps/web/src/features/focus/timerReducer.ts`:
    - `TimerState` shape: `{ status, presetMinutes, startedAt, pausedAt, totalPausedMs, targetEndMs }`.
    - Actions: `START(preset, nowMs)`, `PAUSE(nowMs)`, `RESUME(nowMs)`, `RESET`, `COMPLETE(nowMs)`, `RESTORE(savedState)`.
    - `START`: computes `targetEndMs = nowMs + preset * 60_000`.
    - `RESUME`: extends `targetEndMs` by the pause duration, preserving remaining time exactly.
    - `COMPLETE`: no-op on already-completed state (exactly-once guarantee).
    - `RESET`: returns `IDLE_STATE`.
    - `RESTORE`: validates shape; discards corrupt records (returns idle) — Requirement 15.6.
    - Selectors: `remainingMs(state, nowMs)` (clamped ≥ 0; frozen at `pausedAt` during pause), `isTimerExpired(state, nowMs)`.
    - Persistence: `persistTimerState(state, repo)` / `restoreTimerState(repo)` delegate to `lib/db/timerState.ts`; idle/completed states clear the DB record; corrupt DB records return idle.

- **fast-check installed** as root dev dependency (required for property tests in this batch and later tasks).

### Tests Created

| File                                             | Tests | Property tests                       |
| ------------------------------------------------ | ----- | ------------------------------------ |
| `tests/unit/calculations/intervals.test.ts`      | 13    | 4 property runs (200 runs each)      |
| `tests/unit/calculations/dailyTotals.test.ts`    | 14    | 4 property runs (Property 6a–d)      |
| `tests/unit/calculations/qualifyingDays.test.ts` | 18    | 3 property runs (Properties 1 & 2)   |
| `tests/unit/calculations/streaks.test.ts`        | 21    | 4 property runs (Properties 3, 4, 5) |
| `tests/unit/calculations/timerReducer.test.ts`   | 29    | 3 property runs (Properties 7 & 8)   |

### Verification Results (Phase 3–4 batch)

| Check                               | Command                    | Result                                   |
| ----------------------------------- | -------------------------- | ---------------------------------------- |
| Lint                                | `npm run lint`             | pass — 0 problems                        |
| Typecheck (shared, api, web, tests) | `npm run typecheck`        | pass — exit 0                            |
| Unit tests                          | `npm run test:unit`        | pass — **100/100** (95 new + 5 existing) |
| Integration tests                   | `npm run test:integration` | pass — 35/35 (unchanged, no regressions) |
| Web production build                | `npm run build`            | pass — exit 0                            |

Each fast-check property ran ≥ 200 iterations. No test was reported as passing without execution.

### Next

- Phase 3 continuation: calculation modules for subject progress, analytics, CSV export (tasks 3.3–3.5).

## Tasks 3.3 & 3.4 — Session UI + Subject/Topic UI (complete)

### Completed

- **Task 3.3 — Manual session entry UI + session list** (Requirements 3.1, 3.2, 3.5, 3.8)
  - `apps/web/src/app/sessions/page.tsx` — Next.js App Router route (static shell).
  - `apps/web/src/features/study/hooks/useSessions.ts` — Dexie-backed hook: `add`, `update`, `remove`, `reload`; re-fetches after each mutation; loads subjects for dropdown.
  - `apps/web/src/features/study/SessionForm.tsx` — fields: date (YYYY-MM-DD, defaults to today), start time, end time, subject dropdown, notes. Validates: end > start, no future end time, real calendar date, UTC overlap check via `findConflicts` (conflict message names the conflicting session's time range). Day Identity Policy: `tz`/`dayLocal` stored immutably at insert; never re-derived on edit. Edit mode pre-fills from existing session.
  - `apps/web/src/features/study/SessionList.tsx` — most-recent-first list; date filter + subject filter with clear; inline edit (opens `SessionForm` in edit mode); inline delete with brief confirm strip; empty-state; loading/error states.
  - `apps/web/src/features/study/SessionsView.tsx` — composes hook + form + list.

- **Task 3.4 — Subject and topic management UI** (Requirements 4.1–4.4, 4.7, 4.9)
  - `apps/web/src/app/subjects/page.tsx` — route for subject list.
  - `apps/web/src/app/subjects/[id]/page.tsx` — route for subject detail.
  - `apps/web/src/features/subjects/hooks/useSubjects.ts` — Dexie-backed hook: `add`, `update`, `remove` (via `deleteSubjectWithSnapshots`); loading/empty/error states.
  - `apps/web/src/features/subjects/hooks/useTopics.ts` — hook for topics by subjectId: `add`, `update`, `remove` (via `deleteTopicWithSnapshots`), `toggle` (checkpoint); also fetches checkpoint ratios.
  - `apps/web/src/features/subjects/SubjectList.tsx` — inline add, inline rename, delete with `ConfirmDialog`; topic-count per subject; link to detail.
  - `apps/web/src/features/subjects/SubjectDetail.tsx` — editable subject name, topic list with add/edit/delete, four independent checkpoint toggle buttons (aria-pressed), progress bar; `ConfirmDialog` on topic delete.
  - `apps/web/src/features/subjects/SubjectsView.tsx` / `SubjectDetailView.tsx` — page-level client wrappers.
  - `apps/web/src/components/ui/ConfirmDialog.tsx` — modal dialog, keyboard-navigable (Escape closes, focus trap).
  - `apps/web/src/components/layout/AppNav.tsx` — sticky top nav with Home, Sessions, Subjects links; active state.
  - `apps/web/src/app/layout.tsx` — updated to include `AppNav` and `<main>` wrapper.
  - `DuplicateNameError` and `SessionOverlapError` caught and surfaced as inline messages throughout.
  - Tailwind CSS, Lucide React, light/dark tokens, responsive, accessible.

- **Integration tests** `tests/integration/subjects-topics-sessions.test.ts` (19 new tests):
  - Session CRUD and overlap detection.
  - Subject/topic CRUD with duplicate-name rejection.
  - `deleteSubjectWithSnapshots`: snapshot names, FK nulled, unrelated sessions untouched, detached sessions remain queryable.
  - `deleteTopicWithSnapshots`: subject and siblings intact, FK null + snapshot on session.

- **E2e tests**:
  - `tests/e2e/sessions.spec.ts` (2 tests): navigate to Sessions page; create → verify → edit → delete a session.
  - `tests/e2e/subjects.spec.ts` (2 tests): navigate to Subjects page; create subject → detail → create topic → delete subject via dialog.

### Verification Results (Tasks 3.3 & 3.4)

| Check                               | Command                    | Result                                                                                |
| ----------------------------------- | -------------------------- | ------------------------------------------------------------------------------------- |
| Lint                                | `npm run lint`             | pass — 0 problems                                                                     |
| Typecheck (shared, api, web, tests) | `npm run typecheck`        | pass — exit 0                                                                         |
| Unit tests                          | `npm run test:unit`        | pass — 100/100 (no regressions)                                                       |
| Integration tests                   | `npm run test:integration` | pass — **54/54** (19 new + 35 existing)                                               |
| Web production build                | `npm run build`            | pass — exit 0; routes: `/`, `/_not-found`, `/sessions`, `/subjects`, `/subjects/[id]` |
| E2e tests                           | `npm run test:e2e`         | pass — **5/5** (1 existing home-page + 2 sessions + 2 subjects)                       |

No Cloudflare resources created or deployed. No D1 migrations added.

## Tasks 3.5, 3.6, 3.7 — Checkpoint UI, Focus Timer UI, Exam Management UI (complete)

### Completed

- **Task 3.5 — Checkpoint UI** (Requirements 4.5, 4.6, 4.8)
  - `apps/web/src/features/subjects/checkpoints/CheckpointToggles.tsx` — four named toggle buttons (`aria-pressed`, keyboard-accessible), each calling `toggleCheckpoint` on click; reflects current state from topic record. Already implemented.
  - `apps/web/src/features/subjects/SubjectDetail.tsx` — checkpoints integrated into each topic row; per-subject progress bar and per-checkpoint fraction display (X/Y). Already implemented.
  - `apps/web/src/components/layout/AppNav.tsx` — updated with "Focus" and "Exams" nav items (also serves tasks 3.6 and 3.7).
  - `tests/integration/checkpoints.test.ts` — Property 10 fast-check integration test (≥100 runs): for any topic with any initial state, toggling checkpoint K changes only K; all others identical. Already implemented; fixed one TypeScript diagnostic (message arg position).
  - `tests/e2e/checkpoints.spec.ts` — toggle each checkpoint, verify independence after each toggle; multiple-checkpoints-set scenario.

- **Task 3.6 — Focus Timer UI** (Requirements 5.1–5.8)
  - `apps/web/src/features/focus/TimerView.tsx` — idle/running/paused/completed states, timestamp-based countdown (targetEndMs - Date.now()), preset selector, Pause/Resume/Reset/Start New. Already implemented.
  - `apps/web/src/features/focus/hooks/useTimer.ts` — `useReducer` wrapping `timerReducer`; persists state on START/PAUSE/RESUME; restores on mount (expired states immediately complete and create one session); exactly-once session creation ref guard; removed unused `SESSION_GUARD_KEY` constant and stale `eslint-disable-next-line` comment causing lint error.
  - `apps/web/src/app/focus/page.tsx` — Next.js App Router route. Already implemented.
  - `tests/e2e/focus-timer.spec.ts` — navigate via AppNav; start→pause→resume→reset cycle; reload mid-run with remaining-time comparison.
  - `tests/integration/timer-completion.test.ts` — expired timer integration proof (Requirements 5.6, 5.7): persists a past-targetEndUtc state, verifies `isTimerExpired` detects it, verifies exactly one session created, verifies duplicate guard prevents second session.

- **Task 3.7 — Exam Management UI** (Requirements 6.1–6.6)
  - `apps/web/src/features/exams/ExamList.tsx` — two sections (Upcoming / Past); days-until countdown (date-fns `differenceInCalendarDays`); edit + ConfirmDialog delete per exam; visually muted past exams; empty state per section.
  - `apps/web/src/features/exams/ExamsView.tsx` — page-level client wrapper composing `useExams`, `ExamForm`, `ExamList`; loads subjects for the dropdown.
  - `apps/web/src/app/exams/page.tsx` — Next.js App Router route.
  - `apps/web/src/features/exams/ExamForm.tsx` — existing form; removed unused `emptyInput` function (TypeScript diagnostic).
  - `apps/web/src/features/exams/hooks/useExams.ts` — load/add/update/remove; upcoming/past split. Already implemented.
  - `tests/e2e/exams.spec.ts` — navigate; create with future date → verify in Upcoming → edit → delete → verify gone; past-date rejection test.

### Verification Results (Tasks 3.5, 3.6, 3.7)

| Check                               | Command                    | Result                                                                                                    |
| ----------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------- |
| Lint                                | `npm run lint`             | pass — 0 problems                                                                                         |
| Typecheck (shared, api, web, tests) | `npm run typecheck`        | pass — exit 0                                                                                             |
| Unit tests                          | `npm run test:unit`        | pass — **100/100** (no regressions)                                                                       |
| Integration tests                   | `npm run test:integration` | pass — **64/64** (5 new timer-completion + 59 existing)                                                   |
| Web production build                | `npm run build`            | pass — exit 0; routes: `/`, `/_not-found`, `/exams`, `/focus`, `/sessions`, `/subjects`, `/subjects/[id]` |
| E2e tests                           | `npm run test:e2e`         | pass — **13/13** (4 new: checkpoints×2, focus×3, exams×3; 5 existing)                                     |

Property 10 (checkpoint independence) validated with ≥100 fast-check runs (5/5 property test cases pass).  
Timer expired-session creation (Requirements 5.6, 5.7) covered by integration test with mocked time rather than a 30-minute e2e wait.

No Cloudflare resources created or deployed. No D1 migrations added.

## Tasks 3.8, 4.3, 4.4, 4.5 — Completed

### 3.8 — Dashboard

- `features/dashboard/DashboardView.tsx`, `features/dashboard/hooks/useDashboard.ts`
- `app/page.tsx` — replaced placeholder with full dashboard
- Today's minutes progress, 7-day bar chart (Recharts), streak, XP, next exam card
- Loading/empty/error states; recomputes from full history

### 4.3 — Sync-queue computation

- `lib/calculations/syncSummary.ts` — `computeSyncEntries` (pure, midnight-split, no extra fields)
- `features/gamification/hooks/useSyncQueue.ts` — enqueue hook
- `tests/unit/calculations/syncSummary.test.ts` — midnight split, overlap-once, field-only, cap/sanity

### 4.4 — Analytics views

- `features/analytics/AnalyticsView.tsx`, `features/analytics/hooks/useAnalytics.ts`
- `components/charts/DailyStudyChart.tsx`, `WeeklyStudyChart.tsx`, `SubjectMinutesChart.tsx` (Recharts)
- `app/analytics/page.tsx` — route `/analytics`
- Date range selector (7d/30d/90d/all), daily/weekly/subject charts, sanity flags, empty states

### 4.5 — CSV export

- `lib/calculations/csvExport.ts` — `exportSessionsToCsv` + `downloadCsv` (browser-only)
- Proper CSV escaping (commas, quotes, newlines); documented column schema
- `tests/unit/calculations/csvExport.test.ts` — Property 13 round-trip (≥100 fast-check runs) + edge cases

### Verification

| Check            | Result                                                                         |
| ---------------- | ------------------------------------------------------------------------------ |
| lint             | ✅ 0 problems                                                                  |
| typecheck        | ✅                                                                             |
| test:unit        | ✅ 134/134                                                                     |
| test:integration | ✅ 64/64                                                                       |
| build            | ✅ routes: /, /analytics, /exams, /focus, /sessions, /subjects, /subjects/[id] |
| test:e2e         | ✅ 21/21                                                                       |

## Phases 5 to 8 and the move to free hosting

### What was built

- **Phase 5, accounts:** D1 migrations, the Hono API with sessions, CSRF protection, rate limits and one error format, profile and account deletion, and the web app's API client.
- **Phase 6, social features:** friends, groups with join codes, leaderboards labelled "Self-reported", XP and streaks computed on the server, and background sync of daily totals.
- **Phase 7, app:** layout from 320 px, light and dark themes, settings, local deletion, installation, offline use and an update prompt.
- **Phase 8, checks:** unit, integration and browser suites, [security and privacy review](SECURITY_REVIEW.md), accessibility tests and the [deployment guide](DEPLOYMENT.md).
- **Free hosting:** the site and the API became one Cloudflare Worker, and password hashing moved into the browser, because the free plan allows 10 ms of CPU time per request.
- **Restore from a backup** in Settings.

### Results on 2026-12-26

| Check                           | Command                 | Result                                                                                          |
| ------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------- |
| Lint                            | `npm run lint`          | pass                                                                                            |
| Types, all packages and tests   | `npm run typecheck`     | pass                                                                                            |
| Formatting                      | `npm run format:check`  | pass                                                                                            |
| Unit and integration tests      | `npx vitest run`        | 709 of 709                                                                                      |
| Browser tests (Chromium)        | `npm run test:e2e`      | 158 of 158                                                                                      |
| Production build                | `npm run build`         | pass, 15 static pages                                                                           |
| README steps in a fresh copy    | install, migrate, build | pass                                                                                            |
| Line coverage of calculations   | vitest with v8          | web 100 %, shared 100 %, timer reducer 98 %, API services 99 %                                  |
| Known vulnerabilities           | `npm audit --omit=dev`  | 0 (some remain in wrangler's local tooling, which is not deployed)                              |
| CPU time per API request, local | separate measurement    | about 2 ms (session), 3 ms (sign-in, leaderboard with 2,000 users), 5 ms (sync with 1,000 days) |

### Still open

- **8.2** asks for a green run in CI. The suite is green locally; the project has no CI.
- **8.5** asks for a manual screen-reader pass. Only the automated accessibility and keyboard tests were done.
- **8.8 and 8.9**, Cloudflare resources and deployment, need the owner's account and approval.

### Not tested

Safari and Firefox, real phones, high-contrast mode, and anything on Cloudflare's own servers. The changes for free hosting got their independent review later, with the redesign below.

## Redesign, monthly hours and profile

### What was built

- **New design**, dark by default: Home is a table of all topics with their checkpoints, study time and last day; a subject page opens a topic beside the list; the timer page shows only the countdown while it runs; analytics start with a grid of the year. All earlier features are still there.
- **Monthly study hours** on every leaderboard, for the current UTC month. The server adds up the daily totals it already had, so no new table and no new upload was needed. A new account sends older days in steps, so its month is complete within three days.
- **Profile page** with all study time to date, days studied, streaks and XP. It is calculated on the device and works offline and without an account. Badges are planned for a later version and are not started.

### Independent review

Three AI reviewers that had not written the code checked the server change, the redesign and the free-hosting changes (password step, single Worker, backup restore). Three others tried to refute their findings. Seven problems were confirmed, two of medium and five of low severity, and all are fixed:

- The skip link replaced the subject or topic kept in the address, so the page lost it.
- The subject page did not follow a finished timer, another tab or midnight, and a second tab could undo a checkpoint.
- Messages about one topic stayed when another was opened; switching subjects lost the keyboard focus; opening the same topic twice added steps to the browser history.
- Home no longer showed total XP and the minutes of the last seven days.
- A damaged session length in a backup could fill years with study time. Sessions longer than 48 hours now count as damaged.

One more reviewer read these fixes and found four rare timing problems. Those are fixed too, but nobody has reviewed that last change; only the tests cover it.

### Results on 2026-12-26

| Check                         | Command                | Result                |
| ----------------------------- | ---------------------- | --------------------- |
| Lint                          | `npm run lint`         | pass                  |
| Types, all packages and tests | `npm run typecheck`    | pass                  |
| Formatting                    | `npm run format:check` | pass                  |
| Unit and integration tests    | `npx vitest run`       | 767 of 767            |
| Browser tests (Chromium)      | `npm run test:e2e`     | 182 of 182            |
| Production build              | `npm run build`        | pass, 16 static pages |
| Known vulnerabilities         | `npm audit --omit=dev` | 0                     |

The open points and the untested environments listed in the section above are unchanged.

## New look in the StudyDesk style

The owner chose another design as the model, so the look described in the section above is replaced. Monthly hours and the profile page stay as they are, and the server was not changed.

### What was built

- **Layout**: a sidebar on the left from 1024 pixels, with the pages in two groups, the streak, an open timer and the account. Phones and tablets keep the bottom bar.
- **Look**: a calm green palette in dark and light, everything on cards, one set of buttons, one kind of form on every page.
- **Home**: the days left to the next exam as headline, the six hours as four blocks of 90 minutes, a suggestion what to study next, the last seven days, all topics, and the month.
- **Other pages**: sessions grouped by day with the study time of the day, exams with the days left, subjects with their progress, a topic open beside its list on wide windows.

Blocks and suggestions are calculated on the device (`studyBlocks.ts` and `studyNext.ts` in `apps/web/src/lib/calculations/`). Nothing new is sent to the server.

### Left out of the design

These parts of the model need a decision first: a choice of exam (JEE, NEET, CUET), mock test scores, rest days (they change the streak rule on the server), due dates for revision. "Studying now" and rankings by exam would send private data to the server, which the privacy rule forbids.

### Independent review

Three AI reviewers that had not written the code checked correctness, accessibility and the look, and three others tried to refute what they found. 27 of 28 findings were confirmed, none of high severity, and all are fixed. The most important:

- An open topic did not stay in view beside a long list.
- Study time of a day on the sessions page counted time after midnight for the wrong day.
- Large text in the browser settings made Home and the subject page overflow.
- Home offered to start a block while a timer was already open.
- Contrast themes hid the keyboard focus on some choices and the progress bars.

One more reviewer read the fixes and found three smaller problems, among them that long notes hid the buttons of an open topic. Those are fixed too; only the tests cover that last change.

### Results on 2026-12-26

| Check                         | Command                | Result                |
| ----------------------------- | ---------------------- | --------------------- |
| Lint                          | `npm run lint`         | pass                  |
| Types, all packages and tests | `npm run typecheck`    | pass                  |
| Formatting                    | `npm run format:check` | pass                  |
| Unit and integration tests    | `npx vitest run`       | 780 of 780            |
| Browser tests (Chromium)      | `npm run test:e2e`     | 190 of 190            |
| Production build              | `npm run build`        | pass, 16 static pages |
| Known vulnerabilities         | `npm audit --omit=dev` | 0                     |

Safari, Firefox, real phones and a real screen reader are still untested, and nothing is deployed.

## Indigo look, new screens and a demo

The owner did not like the green, so the look of the section above is replaced once more: near-black with thin borders and one indigo colour, after Linear. The layout, the sidebar and the server stay as they were.

### What was built

- **Home**: the topics are a checklist by subject, ticked in place, also on phones. Filters show what is left to revise, not started or finished. The filter stays when a topic is opened and closed again.
- **Subject page**: the topics as a path in the order they were added, with the next one marked and a button to study it.
- **Focus**: while a timer runs, only the topic, the time and Pause are on the screen, with Cancel and the way back small below.
- **Analytics**: the past year first, then the hours by subject, then the days and weeks.
- **Friends**: in the order of their study time this month, with their streak.
- **Demo**: `npm run demo` serves the finished build with the data of a fictional student on http://localhost:8790/demo.html. It is in `scripts/demo/`, uses a temporary database and browser storage of its own, and is not part of the site.

New calculations are in `topicPath.ts` and `friends.ts` in `apps/web/src/lib/calculations/`. Nothing new is sent to the server: the hours of friends come from the leaderboard that was there before.

### Left out of the ideas

"Studying now" and a ranking within the same exam would send private data to the server, which the privacy rule forbids. Friends are ranked by month and not by week, because the server has monthly hours.

### Independent review

Four AI reviewers that had not written the code checked correctness, the look, accessibility and the demo, and four others tried to refute what they found. 34 of 37 findings were confirmed, and all are fixed. The most important:

- Phones showed the checkpoints on Home but could not tick them there.
- The revision filter was lost after opening a topic and going back.
- On small phones the navigation bar covered the Start button of the focus timer.
- After a topic was added, the first tick moved the list, so that a second tick could hit another topic.
- The friends page waited for the leaderboard, and lost the hours without a word when that failed.
- The demo could erase real data if someone started it on the port of the real app. It now refuses those ports.

Two more reviewers read the fixes and found eight smaller problems, which are fixed too. No reviewer has read those last changes. Tests cover some of them; the demo was started and stopped by hand at nine moments, and opened in three tabs at once.

### Results on 2026-12-27

| Check                      | Command                | Result                |
| -------------------------- | ---------------------- | --------------------- |
| Lint                       | `npm run lint`         | pass                  |
| Types, with the demo       | `npm run typecheck`    | pass                  |
| Formatting                 | `npm run format:check` | pass                  |
| Unit and integration tests | `npx vitest run`       | 794 of 794            |
| Browser tests (Chromium)   | `npm run test:e2e`     | 201 of 201            |
| Production build           | `npm run build`        | pass, 16 static pages |
| Known vulnerabilities      | `npm audit --omit=dev` | 0                     |

No page is wider than the window at seven widths from 320 to 1440 pixels with 20 and 24 pixel browser text. Safari, Firefox, real phones and a real screen reader are still untested, and nothing is deployed.

## Checks before the first deployment

Three AI reviewers looked at the public API, at how the site runs on Cloudflare and at the newest screens, and three others tried to refute their findings. All findings were confirmed, and none would have stopped a release. Fixed:

- A file that is missing during a later deployment was answered with a 404 that browsers may keep for a year. The rule in `_headers` that caused it is gone, and the service worker checks its files with the server when it installs.
- Every sign-in read all rows of `auth_sessions`. Migration `0006` adds the missing index.
- Text typed into the form of a topic was lost when another topic was opened. It is kept until it is saved or cancelled, or the page is reloaded.
- A topic whose only session lies within a longer one was shown as never studied.
- "Friend request sent" was shown although the other user had asked first and the friendship was already made.

Not changed: the global leaderboard reads one row per user, so somebody who registers thousands of false accounts could use up the free daily allowance. Accounts and leaderboards would then stop until midnight UTC, without a bill; studying continues.

### Results on 2026-12-27

| Check                      | Command                | Result     |
| -------------------------- | ---------------------- | ---------- |
| Lint                       | `npm run lint`         | pass       |
| Types, with the demo       | `npm run typecheck`    | pass       |
| Formatting                 | `npm run format:check` | pass       |
| Unit and integration tests | `npx vitest run`       | 796 of 796 |
| Browser tests (Chromium)   | `npm run test:e2e`     | 202 of 202 |

## First deployment, 2026-12-27

Version `8c3faa69` is at https://studyquest.letsstudy.workers.dev, on the free plan. How it was done is in [DEPLOYMENT.md](DEPLOYMENT.md). Checked on the live site with Chromium:

| Check                                                                                                     | Result                        |
| --------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Two users register, sync, compare, become friends, share a group; one signs in again, deletes the account | pass, no private data sent    |
| All 13 main pages load without errors, and open offline after the first visit                             | pass                          |
| Security headers, 404 for unknown addresses, 401 without a session, 403 without a CSRF token              | pass                          |
| Session cookie                                                                                            | `HttpOnly`, `Secure`, `Lax`   |
| Rate limit                                                                                                | 429 from the eleventh sign-in |
| CPU time of 51 API requests                                                                               | median 1 ms, at most 7 ms     |

The test accounts were deleted afterwards. Plain `http://` is answered by Cloudflare too, but browsers never use it for `.dev` addresses; Chromium opened the site with `https`.

Still untested: Safari, Firefox, a real phone (also how long signing in takes on an old one), and a real screen reader.

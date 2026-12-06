# Design Document — StudyQuest

## Overview

StudyQuest is a local-first study tracking PWA. The Next.js frontend (Cloudflare Pages, adapter flagged in Key Decisions) owns all personal study data in IndexedDB via Dexie.js. A Hono API on Cloudflare Workers with D1 holds only users, authentication sessions, friendships, groups, memberships, self-reported daily summaries and the server-computed XP ledger. All study calculations (qualifying days, XP, streaks, overlap merging, day attribution) live in pure, timezone-aware TypeScript modules shared between client and server, unit- and property-tested with Vitest, exercised end-to-end with Playwright.

### Key Decisions

1. **Self-reported trust model.** The client's local session history is the only record of study time; the server cannot independently verify it. The client therefore submits only a minimal daily summary (local calendar date, IANA timezone identifier, total study minutes). The server validates the payload, enforces limits, and **computes XP and streaks itself** from the stored set of daily summaries. Client XP or streak values are never accepted (Requirements 8.6–8.13, 14.7). Leaderboard statistics are labeled self-reported (8.11, 9.1). A corrected summary replaces the previous submission (last submission wins, downward corrections included) and the server recomputes the XP projection (8.8).
2. **Timezone-aware dates.** All day-boundary logic uses `date-fns-tz`-style local-day computation. Sessions store UTC timestamps plus the IANA timezone name captured at start time; the derived `dayLocal` key is stored immutably, so day attribution survives device timezone changes and no session can count toward two local days (3.3, 3.11, 3.12).
3. **Timestamp-based focus timer.** Timer state is a small persisted record (start, pausedAt, targetEnd, completedSessionId) in IndexedDB; countdowns are derived, never accumulated by interval ticks (Requirement 5.1).
4. **Monorepo layout** per structure steering: `apps/web`, `apps/api`, `packages/shared`, `database/migrations`, `tests/`.
5. **Next.js on Cloudflare.** Compatibility requirement, not an assumption: standard Node-hosted Next.js is not directly supported on Cloudflare's edge runtime. The frontend must be built with an adapter that targets Workers — OpenNext Cloudflare adapter (`@opennextjs/cloudflare`) for a Workers deployment, or `@cloudflare/next-on-pages` for the Pages (edge runtime) route. The specific adapter, its supported Next.js version, and required config (e.g. `edge: true` route runtime under next-on-pages, Node APIs in Workers under OpenNext) must be verified against current Cloudflare documentation at implementation start, and the choice recorded in DEPLOYMENT.md. If neither adapter supports the chosen Next.js feature set, fall back to a static export (all personal features are client-side anyway; only leaderboard/group/auth views need the API). See Deployment Design.

## Architecture

```mermaid
flowchart TD
  subgraph Browser
    UI[Next.js App Router UI]
    SW[Service Worker - app shell cache, offline fallback]
    DB[(IndexedDB / Dexie - private data)]
    CALC[Calculation modules - pure TS]
    SYNC[Daily summary sync queue]
  end
  subgraph Cloudflare
    PAGES[Pages - static/SSR frontend]
    API[Hono API on Workers - Zod validation, auth, rate limits]
    D1[(D1 - accounts, sessions, friendships, groups, memberships, daily summaries, XP ledger)]
  end
  UI --> DB
  UI --> CALC
  CALC --> DB
  UI --> SYNC
  SYNC -->|HTTPS, session cookie, minimal daily summary| API
  API --> D1
  UI -->|leaderboards, groups, auth| API
  SW --> UI
```

### Communication flows

- **Frontend ↔ IndexedDB:** synchronous-feeling async access through Dexie repositories only (`lib/db/*`); no component touches IndexedDB directly. All reads/writes are local, so study features never require network.
- **Frontend ↔ backend:** one typed `ApiClient` (`lib/api/*`) over HTTPS JSON to the Hono API's `/v1` base, authenticated by the HttpOnly `sq_session` cookie; state-changing requests carry the CSRF double-submit header. Only cloud features (auth, friends, groups, leaderboards, daily-summary submission) use this channel.
- **Backend ↔ D1:** Hono services issue **parameterized SQL only** through a thin DB helper bound to the D1 binding. No other backend component touches D1.
- **Frontend ↔ service worker:** the SW intercepts navigations and static assets (cache-first) and never intercepts/caches authenticated API responses or mutating requests.
- **Sync queue:** the web app computes the day's minutes locally, enqueues `{day, tz, minutes}`, and drains the queue to `POST /v1/sync/summary` when online and authenticated. This is the only path by which study-derived data leaves the device.

### Frontend structure (apps/web/src)

- `app/` — routes: dashboard, focus, subjects, exams, analytics, leaderboard, groups, settings, login/register.
- `features/<name>/` — feature components and hooks (authentication, dashboard, study, subjects, focus, exams, analytics, gamification, leaderboard, settings).
- `lib/db/` — Dexie init, schema, migrations, repositories (sessions, subjects, topics, exams, preferences, timer state, sync queue).
- `lib/calculations/` — pure modules: `dailyTotals.ts`, `qualifyingDays.ts`, `xp.ts`, `streaks.ts`, `subjectProgress.ts`, `analytics.ts`, `csvExport.ts`.
- `lib/api/` — typed API client, error model, CSRF token handling.
- `hooks/`, `components/{ui,layout,charts}`.

### Backend structure (apps/api/src)

- `routes/` — `auth.ts`, `users.ts`, `friends.ts`, `groups.ts`, `leaderboard.ts`, `sync.ts`.
- `middleware/` — `auth.ts` (session cookie → user), `csrf.ts` (double-submit or origin check), `rateLimit.ts` (per-IP+route buckets), `error.ts`.
- `services/` — `authService.ts` (hashing via Web Crypto-compatible library), `sessionService.ts`, `groupService.ts`, `summaryService.ts` (validation, upsert, full recompute of XP ledger/streak projection), `leaderboardService.ts`.
- `utils/` — id generation, SQL helpers (always parameterized).

### Shared package (packages/shared/src)

- `types/` — API request/response DTOs, leaderboard entry, daily summary.
- `schemas/` — Zod schemas reused by client forms and API validation.
- `constants/` — `QUALIFYING_MINUTES = 360`, `XP_PER_QUALIFYING_DAY = 10`, `STREAK_BONUS_XP = 50`, `STREAK_BONUS_INTERVAL_DAYS = 7`, timer presets `[30,45,60,90]`.

## Data Models

### 3.1 IndexedDB (Dexie) — private, version 1

All tables below are **private**: they never leave the device. Detailed analytics are not a separate stored copy but pure derivations of `sessions` (see Calculation Module Designs), which satisfies the "analytics in IndexedDB" boundary — nothing analytics-related is ever uploaded (14.1, 7.7).

```ts
// subjects
{ id: string /* uuid v4, PK */
, name: string            // unique among subjects (app-level check)
, color: string | null    // hex
, createdAt: string /* ISO-8601 UTC */ }

// topics (child of subject)
{ id: string /* uuid, PK */
, subjectId: string       // -> subjects.id (FK, app-level)
, name: string
, note: string | null
, checkpoints: { earlyBird: boolean; intermediate: boolean; revisionDone: boolean; pro: boolean } // four INDEPENDENT flags
, createdAt: string }

// study sessions (the only source of study time)
{ id: string /* uuid, PK */
, startedAtUtc: string    // ISO-8601 UTC instant
, durationMin: number     // > 0
, subjectId: string | null
, topicId: string | null
, subjectNameSnapshot: string | null  // frozen names for detached history (4.3, 4.10)
, topicNameSnapshot: string | null
, tz: string              // IANA identifier active at session start; IMMUTABLE
, dayLocal: string        // 'YYYY-MM-DD' derived from startedAtUtc + tz; IMMUTABLE
, source: 'timer' | 'manual'
, createdAt: string }

// exams
{ id: string /* uuid, PK */
, title: string
, subjectId: string | null
, subjectNameSnapshot: string | null
, examDateLocal: string   // 'YYYY-MM-DD', must be in the future at creation
, note: string | null
, createdAt: string }

// preferences (singleton)
{ key: 'prefs'            // PK
, theme: 'light' | 'dark' | 'system'
, defaultTimerMin: 30 | 45 | 60 | 90
, timezoneOverride: string | null }

// focus timer state (singleton)
{ id: 'active'            // PK
, presetMin: 30 | 45 | 60 | 90
, startedAtUtc: string
, pausedAtUtc: string | null
, targetEndUtc: string
, subjectId: string | null
, topicId: string | null
, completedSessionId: string | null
, updatedAt: string }

// sync queue (only cloud-bound data)
{ id: string /* dayLocal, PK */
, dayLocal: string
, tz: string
, minutes: number        // 0..1440, de-overlapped day total
, status: 'pending' | 'synced'
, syncedAt: string | null
, attempts: number }
```

Dexie schema (v1):

```ts
db.version(1).stores({
  subjects:   'id, &name, createdAt'
  topics:     'id, subjectId, &[subjectId+name]'
  sessions:   'id, dayLocal, startedAtUtc, subjectId, topicId, [dayLocal+subjectId], source'
  exams:      'id, examDateLocal, subjectId'
  preferences:'id'
  timerState: 'id'
  syncQueue:  'id, status'
})
```

Constraints enforced at the repository layer (IndexedDB has no declarative FKs): duration > 0; `dayLocal` derived once and never rewritten on timezone change; `subjectId/topicId` either valid or null with a name snapshot required when null; overlap check on add/update (see Business Logic).

### 3.2 Cloudflare D1

These are the **only** permitted tables (Requirement 14.2). `xp_awarded` and streaks are server-derived, never client-submitted.

```sql
-- 0001_initial.sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,          -- PBKDF2/Argon2id, never plaintext
  created_at INTEGER NOT NULL
);

CREATE TABLE auth_sessions (             -- login sessions; NOT study sessions
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,      -- SHA-256 of the CSPRNG token
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_auth_sessions_expiry ON auth_sessions(expires_at);

-- 0002_social.sql
CREATE TABLE friendships (
  user_id_a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id_b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted')),
  requested_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id_a, user_id_b),
  CHECK (user_id_a < user_id_b)
);
CREATE INDEX idx_friendships_b ON friendships(user_id_b, status);

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                    -- account deletion removes owned groups;
                                    -- group_members rows cascade with them
  join_code TEXT UNIQUE NOT NULL,       -- >= 8 chars, CSPRNG, base32
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_groups_owner ON groups(owner_id);

CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX idx_group_members_user ON group_members(user_id);

-- 0003_leaderboard.sql
CREATE TABLE daily_summaries (          -- SELF-REPORTED minutes; no XP/streak columns
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                    -- 'YYYY-MM-DD' user-local date at submission
  tz TEXT NOT NULL,                     -- IANA identifier recorded with the day
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1440),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)             -- idempotency key: last submission wins (8.8, 8.9)
);

CREATE TABLE xp_ledger (                -- 100% server-computed
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('daily','streak_bonus')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, day, kind)           -- deterministic rows: one daily + one bonus
                                         -- entry per (user, day); the full-set
                                         -- recompute writes exactly these rows
);
CREATE INDEX idx_xp_ledger_user ON xp_ledger(user_id, day);
```

XP per user = `SUM(xp_ledger.amount)`, rewritten (delete+reinsert within a transaction) whenever a user's summary set changes; the `UNIQUE (user_id, day, kind)` constraint makes the rewrite deterministic and conflict-free. Current streak is computed from `daily_summaries` using the day-adjacency rule in the Day Identity Policy below. Tie-breaks use `users.username` (9.5). No table exists for study sessions, subjects, topics, notes, checkpoints, exams, preferences or analytics (14.2).

**Deletion integrity (1.10, 10.5):** `DELETE /users/me` cascades through FKs: auth_sessions, friendships (either side), daily_summaries, xp_ledger, group_members rows, and **owned groups (with their memberships)**. Removing a member from a group deletes only that `group_members` row.

### 3.3 Relationships

- Subject 1—N Topics 1—N checkpoint flags (embedded, independent).
- Session N—1 optional Subject/Topic (soft reference). **Deletion policy (4.3, 4.9, 4.10):** deleting a subject or topic never deletes sessions; the repository transaction (a) writes `subjectNameSnapshot`/`topicNameSnapshot` onto every affected session, (b) nulls the references, (c) then removes the entity. Historical records stay readable and all statistics remain computable.
- User 1—N daily_summaries; server-computed 1—N xp_ledger entries (cloud).
- User N—N friendships (ordered pair, smaller id first); Group N—N users via group_members.

## API Contracts

Base: `https://api.studyquest.example/v1`. All bodies JSON, validated by shared Zod schemas. Auth via HttpOnly `sq_session` cookie (Secure in prod, SameSite=Lax); state-changing requests additionally require `X-CSRF-Token` matching a non-HttpOnly `sq_csrf` cookie (double-submit). Errors: `{ error: { code: string, message: string, fields?: Record<string,string> } }` with codes `VALIDATION_ERROR`, `UNAUTHENTICATED`, `USERNAME_TAKEN`, `INVALID_CREDENTIALS`, `INVALID_JOIN_CODE`, `INVALID_SUMMARY`, `SUBMISSION_LIMIT_EXCEEDED`, `RATE_LIMITED`, `NOT_FOUND`, `FORBIDDEN`.

**Zod request schemas (shared package, reused by forms and API):**

- `RegisterRequest { username: 3-30 chars, /^[a-z0-9_]+$/; displayName: 1-50 chars; password: min 10 chars }`
- `LoginRequest { username, password }`
- `DisplayNamePatch { displayName: 1-50 chars }`
- `DailySummaryRequest { day: YYYY-MM-DD real calendar date; tz: valid IANA identifier; minutes: integer 0-1440 }` - **no `xp` and no `streak` field exists in any schema** (8.6, 14.7).
- `GroupCreate { name: 1-50 chars }`, `GroupJoin { joinCode: 8-16 base32 chars }`, `FriendRequest { username }`

| Method & Path                                                                        | Auth               | Rate limit              | Purpose                         | Request -> Response                                  |
| ------------------------------------------------------------------------------------ | ------------------ | ----------------------- | ------------------------------- | ---------------------------------------------------- |
| POST /auth/register                                                                  | -                  | 10/min/IP + 5/day/IP    | Create account                  | `{username, displayName, password}` -> `201 {user}`  |
| POST /auth/login                                                                     | -                  | 10/min/IP               | Start session                   | `{username, password}` -> `200 {user}` + cookies     |
| POST /auth/logout                                                                    | yes                | 30/min                  | End session                     | `{}` -> `204`                                        |
| GET /auth/me                                                                         | yes                | 60/min                  | Current user                    | - -> `200 {user}` or `401`                           |
| PATCH /users/me                                                                      | yes                | 10/min                  | Update display name             | `{displayName}` -> `200 {user}`                      |
| DELETE /users/me                                                                     | yes                | 5/min                   | Delete account + cloud data     | `{}` -> `204`                                        |
| GET /users/search?q=                                                                 | yes                | 30/min                  | Exact username search           | - -> `200 {user[]}` (public fields)                  |
| POST /friends/requests                                                               | yes                | 20/min                  | Send request                    | `{username}` -> `201 {requestId}`                    |
| POST /friends/requests/:id/accept or decline                                         | yes                | 20/min                  | Respond                         | - -> `200`                                           |
| GET /friends                                                                         | yes                | 60/min                  | List friends                    | - -> `200 {user[]}`                                  |
| DELETE /friends/:username                                                            | yes                | 20/min                  | Remove                          | - -> `204`                                           |
| POST /groups                                                                         | yes                | 5/min                   | Create group                    | `{name}` -> `201 {group, joinCode}`                  |
| POST /groups/join                                                                    | yes                | 5/min/IP                | Join via code                   | `{joinCode}` -> `200 {group}`                        |
| GET /groups, GET /groups/:id, DELETE /groups/:id, DELETE /groups/:id/members/:userId | yes (member/owner) | 60/min                  | Manage                          | standard                                             |
| POST /sync/summary                                                                   | yes                | 20/UTC-day/user, 30/min | Submit or correct daily summary | `{day, tz, minutes}` -> `200 {accepted, qualifying}` |
| GET /leaderboard/global?limit&offset                                                 | yes                | 60/min                  | Ranked list                     | - -> `200 {entries[], selfReported: true}`           |
| GET /leaderboard/friends                                                             | yes                | 60/min                  | Friends ranked                  | - -> `200 {entries[], selfReported: true}`           |
| GET /leaderboard/group/:groupId                                                      | yes (member)       | 60/min                  | Group ranked                    | - -> `200 {entries[], selfReported: true}`           |

Leaderboard entry: `{ rank, displayName, username, xp, currentStreak }` - nothing else (Requirement 9.3). Every leaderboard response carries the `selfReported` marker so the UI labels it (8.11, 9.1).

**Daily-summary submission semantics (8.7-8.10, 14.7):** the payload contains only `day`, `tz`, `minutes`. The server validates it, upserts by `(user_id, day)` - **last submission wins**, so a corrected (higher or lower) total safely replaces the previous one - then recomputes the user's XP ledger and streak projection from the full stored summary set within one D1 transaction. Duplicate identical submissions are no-ops (idempotent); no path can award XP twice for the same (user, day). Minutes above 1440 are rejected (`INVALID_SUMMARY`); more than 20 submissions per UTC day are rejected (`SUBMISSION_LIMIT_EXCEEDED`). The server **cannot** prove actual study time; minutes are self-reported and all XP/streak math is server-owned.

## Business Logic (Calculation Modules)

All are pure functions over a session list and timezone; no DOM/Dexie imports. The same core math runs twice: in the web app (for the user's own display) and in the API (for the server-authoritative leaderboard projection) — the shared package exports both the pure functions and the constants so the two cannot drift.

### Day Identity Policy (single source of truth for 3.3, 3.11, 3.12, 8.13)

Every local calendar day `d` recorded with timezone `Z` maps to a UTC interval `[startUtc(d, Z), endUtc(d, Z))` (23, 24 or 25 hours under DST). All day-attribution, adjacency and streak logic uses these intervals; nothing merges or double-counts days.

1. **Session day attribution.** A session's UTC interval is split at the local midnights of the timezone active at its start time. Each **fragment** is attributed to exactly one local day (the calendar day containing it). The session record's `dayLocal` is the **anchor** (the start fragment's day) used for identity, listing and filters; daily **totals** are computed from fragments, so a session crossing local midnight contributes its pre-midnight minutes to day d and its post-midnight minutes to day d+1, never both to one day and never zero to either. Fragment attribution is immutable once written (3.3, 3.11).
2. **Timezone changes.** A timezone change affects only sessions/fragments started after the change. Previously recorded fragment attributions are never recomputed (3.11, 3.12), so no study minute can move between days or count toward two qualifying days.
3. **Day adjacency (streak continuity).** Two stored days A and B (dates ascending) are _consecutive_ iff `startUtc(B, tzB) <= endUtc(A, tzA)` — i.e., their intervals touch or overlap. Within one timezone this is exactly "B is the next calendar date". Across a timezone change: moving the clock forward (or modestly) keeps adjacent local days overlapping or touching, so the streak continues; moving it far backwards can open a gap, which honestly breaks the streak. Days are never merged, and no day counts twice.
4. **Daily summary identity.** D1 rows are keyed `(user_id, day)`; each row stores its own `tz`. A submission replaces the row for that local date (last submission wins, 8.8); resubmitting the same date with a different `tz` is a correction — the new `tz` replaces the old. Two _different_ local dates (from different timezones) that map onto overlapping UTC intervals remain **two distinct days**, each capped at its own 0–1440 self-reported minutes; adjacency is decided by rule 3, so a timezone change cannot create a duplicate qualifying day out of one stretch of studying.

### Local (web app) — from the session history

- `localDayOf(startedAtUtc, tz) -> 'YYYY-MM-DD'`: derived once at session creation, stored immutably; never recomputed on timezone change (3.3, 3.11, 3.12).
- `fragments(sessions) -> {day, tz, minutes}[]`: split each session's interval at the local midnights of its recorded `tz`; the sum of a day's fragment minutes is that day's total (see Day Identity Policy 1).
- `mergedIntervals(sessions) -> Interval[]`: sort by start, sweep-merge overlapping intervals. This de-duplicates study time so no minute counts twice (3.10); fragment splitting happens **after** merging.
- `dailyTotals(sessions, from, to) -> Map<day, minutes>`: merged intervals, split at local midnights, aggregated per local day. A midnight-crossing session therefore contributes to two days; day keys and fragment attributions are immutable.
- `isQualifyingDay(minutes) -> minutes >= 360` (8.1).
- `xpForDay(minutes) -> 10 | 0` (8.2).
- `streaks(dayMinutes, today) -> { current, longest, milestoneBonuses }`: enumerate maximal runs of qualifying days using the Day Identity Policy adjacency rule; `current` is the trailing run ending at `today` (or the last adjacent day if today has not yet qualified); `longest` is the maximum over the full history (8.5); bonus per run = `floor(runLength/7) * 50` (8.3).
- `totalXpForHistory(sessions)`: `10 * qualifyingDays + sum(bonuses)` — local display value only.
- `overlapCheck(newInterval, existing) -> conflicting session | null`: manual sessions rejected on overlap (3.8); timer sessions warn-and-choose (3.9). Overlap is judged on UTC intervals, independent of timezone.
- Daily summary generation: for each local day, `minutes = dailyTotals(day)` (fragment-based, de-overlapped, clamped 0–1440) and `tz =` the timezone recorded for that day's fragments; queue entries are `{day, tz, minutes}` only (8.6).

### Server (API) — from submitted daily summaries

- Input per submission: `{day, tz, minutes}`, minutes clamped 0–1440 by Zod.
- Upsert by `(user_id, day)`, **last submission wins** (8.8): the corrected value replaces the stored one regardless of direction.
- Recompute in one transaction (8.7–8.9):
  1. Read all of the user's `daily_summaries`, ordered by `day`.
  2. For each day: qualifying = `minutes >= 360`; daily XP = 10 if qualifying else 0.
  3. Group the days into runs using the **Day Identity Policy adjacency rule**: day B follows day A iff `startUtc(B, tzB) <= endUtc(A, tzA)`. Two local dates from different timezones that map onto overlapping UTC intervals are two distinct days (never merged); a timezone change that opens a UTC gap between adjacent local dates breaks the run (8.13).
  4. Streak bonuses: `floor(runLength/7) * 50` per run, keyed to the run's 7th, 14th, ... day.
  5. Rewrite `xp_ledger` (delete + reinsert within the transaction) — idempotent: identical resubmissions reproduce the same ledger, so duplicates cannot double-award (8.9).
  6. Persist; the user's leaderboard XP and current streak are read from this projection.
- Abuse limits (8.10): 0–1440 minute clamp, <= 20 summary submissions per UTC day per user, per-IP rate limiting, and no other field is ever accepted.

### Focus timer completion (exactly one session)

State machine `idle -> running <-> paused -> completed -> idle`, persisted record in 3.1. Completion path: when any evaluation observes `now >= targetEndUtc` and `completedSessionId` is null, a single Dexie transaction creates the session (duration = `presetMin`, `tz`/`dayLocal` from start time) and writes `completedSessionId`; subsequent completion observations see the non-null id and do nothing (5.5–5.7). Pause/resume shift `targetEndUtc` by the paused gap (5.2). Corrupt record -> discard (15.6).

### Corrected summaries and streak recalculation

Because step 2 above rebuilds the projection from the **entire** stored summary set, any correction (a day raised above or dropped below 360, a run broken or extended) automatically flows into streaks, bonuses and XP on the next submission. There is no incremental patch path to get wrong.

## PWA and Offline Design

- `manifest.json` + icon set (192/512 png, maskable) in `apps/web/public` (12.1).
- **Caching rules (12.2, 12.7):** service worker precaches the app shell (immutable hashed assets); navigations use stale-while-revalidate against a cache-versioned shell; uncached navigations get the offline fallback page. Only unauthenticated leaderboard GETs may use network-first with a JSON fallback; authenticated API responses and all mutating requests are never stored in any cache.
- **Offline behavior (12.3, 12.4):** session tracking, focus timer, subjects, topics, exams, analytics, CSV export and settings are entirely IndexedDB-backed and function offline; a connectivity indicator disables/queues cloud features.
- **Sync boundary:** the sync queue is the only cloud-bound data and holds `{day, tz, minutes}` only. It drains on `navigator.onLine` and `visibilitychange`, with exponential backoff; D1 upsert by `(user, day)` makes retries and corrections safe and idempotent (8.8, 8.9, 15.4).
- **Update flow (12.6):** a new service worker waits; `skipWaiting` runs only after the user confirms refresh; IndexedDB data is untouched by SW updates.
- **Installation:** standard install prompt criteria (manifest + icons + active SW); no custom install gate beyond a subtle "installable" hint.

## Error Handling

- Client API wrapper normalizes to typed `ApiError { code, message, fields? }`; toasts + inline retry (15.1).
- 401 on cloud features → route to login, local features keep working (15.2–15.3).
- Sync queue retries with exponential backoff; D1 upsert keyed `(user, day)` makes retries idempotent (15.4).
- Dexie failures (quota/corruption) surface a recovery screen offering export-then-purge (15.5).

## Security Design

- **Password hashing:** PBKDF2-SHA256 (310k iterations, 16-byte CSPRNG salt) via Web Crypto, or Argon2id (WASM, Workers-compatible); constant-time comparison. Plaintext never stored or logged (1.3, 13.10).
- **Sessions:** 32-byte CSPRNG token; only its SHA-256 hash stored in `auth_sessions`; cookie `sq_session` HttpOnly, Secure in production, SameSite=Lax; 30-day expiry, sliding renewal; logout deletes the row (1.4, 1.6).
- **CSRF:** double-submit `sq_csrf` cookie + `X-CSRF-Token` header, plus Origin allowlist check, on all non-GET requests (13.6).
- **CORS:** explicit allowlist containing only the Cloudflare Pages origin; no wildcard (4 of tech steering).
- **Rate limiting (production):** Cloudflare-native distributed limiter — the Workers **Rate Limiting API binding** (`ratelimit` in `wrangler.toml`), which is stateful across Worker isolates per key; keys combine IP + route bucket (and user id for the daily submission cap, checked against `daily_summaries.updated_at` count per UTC day in D1). No in-memory state and no "best-effort fallback": if the binding is unavailable, the route **fails closed for security-sensitive endpoints** (register, login, join, summary submission → `503 RATE_LIMITED` with `Retry-After`) and **fails open for read-only leaderboards** while emitting an alert. Local development uses `wrangler dev`'s binding emulation. Limits (per IP unless noted): auth 10/min (+5 registrations/day), user search 30/min, friend/group mutations 20/min, join-code 5/min, leaderboard 60/min, daily summary 30/min and 20 submissions/UTC-day/user (8.10, 13.5). `429 RATE_LIMITED` with `Retry-After`.
- **Input validation:** every route parses with a shared Zod schema first; failures return `400 VALIDATION_ERROR` with field errors (13.3).
- **Authorization:** auth middleware resolves the user; group/leaderboard routes verify membership/ownership (10.4, 10.5); unauthenticated state changes get `401` (1.8, 10.6).
- **SQL:** parameterized statements only via the DB helper; no string interpolation (13.4).
- **Secrets:** Wrangler environment bindings/Vault only; never in client bundles or logs (13.10).
- **Privacy enforcement:** response serializers for public endpoints are typed to the public field set, so email, tokens or private data cannot leak even by accident (9.3, 14.5).

## Deployment Design

Three Cloudflare surfaces, one D1 instance:

1. **Frontend — Cloudflare Pages** (or Workers static assets, the successor surface): the Next.js build output deployed as the web app, with a custom domain and the service worker served from the origin. **Compatibility requirement (flagged, not assumed):** Next.js does not run natively on Cloudflare's edge runtime. Choose at implementation start between (a) `@opennextjs/cloudflare` (Workers runtime, broadest Next.js support, deploys to Workers rather than classic Pages), or (b) `@cloudflare/next-on-pages` (Pages + edge runtime, requires `edge: true` route config and has stricter API limits). Verify current support for the pinned Next.js version in both projects' compatibility matrices before scaffolding, and record the choice in DEPLOYMENT.md. If neither supports the needed feature set, the fallback is `next export` static output — all personal features are client-side; only leaderboard/group/auth views call the API, and those can be plain client fetches.
2. **Backend — Cloudflare Workers:** the Hono API as a Worker with bindings: `DB` (D1), `RATE_LIMIT` (Workers Rate Limiting binding, see Security Design), auth/CSRF secrets via `wrangler secret` (never hardcoded). Deployed separately from the frontend; its `/v1` origin is the only value in the frontend's CORS allowlist. **Verification gate:** the Next.js adapter decision from Key Decision 5 (task 1.5) must be recorded before any deployment task runs — no adapter is assumed working without checking its current support for the pinned Next.js version.
3. **Database — Cloudflare D1:** one database, migrations in `database/migrations/0001..0003` applied with `wrangler d1 migrations apply` (dev: local simulated D1 via `wrangler dev`; test: miniflare). Access only through the Worker's binding — D1 is never exposed over HTTP directly.

Environments: `preview` (per-PR Pages deployment + dev D1) and `production`. `.env.example` documents the frontend vars (API base URL); secrets live only in Cloudflare configuration (tech steering §11). No paid infrastructure or deployment is performed without explicit approval.

## Testing Strategy

- **Unit (Vitest, tests/unit):** every calculation module; timer state-machine transitions (pure reducer); CSV serialization; Zod schemas; D1 SQL via better-sqlite3/`@cloudflare/workers-test` miniflare D1 harness.
- **Integration (tests/integration):** Dexie repositories against `fake-indexeddb` including migration path v0→v1, subject/topic deletion snapshots and overlap rejection; Hono API with miniflare D1: register/login/logout, friend flow, group join, leaderboard privacy (response shape contains only public fields), summary submission limits, idempotency and correction replacement (including downward corrections and streak recompute), timezone-change summary identity.
- **E2E (Playwright, tests/e2e):** flows in Requirement 16.4, including offline dashboard (route interception / `context.setOffline`).
- **Property-based (fast-check):** invariants below, ≥100 runs each.
- CI gate: lint + `tsc --noEmit` + vitest run + build (13.6, 16.6).

## Components and Interfaces

### Frontend module boundaries

- `apps/web/src/lib/db/*` — repositories as defined in `Component Interfaces (key signatures)` below.
- `apps/web/src/lib/calculations/*` — pure modules, no DOM/Dexie imports.
- `apps/web/src/lib/api/*` — `ApiClient` (typed, CSRF, error normalization).
- `apps/api/src/*` — routes/middleware/services as in Architecture.

### Key signatures

```ts
// lib/calculations (shared-usable; server imports the same pure module)
function mergedIntervals(sessions: Session[]): Interval[]
function dailyTotals(sessions: Session[], range: {from: string; to: string}): Map<string, number>
function computeStreaks(dayMinutes: Map<string, number>, today: string): StreakResult
function totalXpForHistory(sessions: Session[]): number
function overlapCheck(interval: Interval, existing: Session[]): Session | null
// StreakResult = { current: number; longest: number; bonuses: {day: string; amount: number}[] }

// apps/api summaryService
async function submitSummary(userId: string, req: DailySummaryRequest): Promise<{accepted: true; qualifying: boolean}>
// validates, upserts (user_id, day) last-write-wins, recomputes ledger+streak in one D1 transaction

// lib/db repositories
interface SessionRepo { add(s: NewSession): Promise<Session>; update(id, patch): Promise<void>; remove(id): Promise<void>; byDay(day: string): Promise<Session[]>; byRange(from, to): Promise<Session[]>; findConflicts(interval: Interval): Promise<Session[]> }
interface SubjectRepo { deleteWithSnapshots(id: string): Promise<void> /* transactional: snapshot names onto sessions, null refs, delete entity */ }

// api client
class ApiClient { get<T>(path: string): Promise<T>; post<T>(path, body): Promise<T>; ... }
```

## Correctness Properties

These properties use fast-check (≥100 runs each, in `tests/unit/properties`). Each maps to one Vitest property test. UI, CRUD, config and side-effect behaviors are covered by the integration and E2E strategy in the Testing Strategy section instead.

### Property 1: Qualifying threshold

For any minutes value, `isQualifying(m) = (m >= 360)`; monotone non-decreasing in m; strictly false at 359, true at 360. **Validates: Requirements 8.1**

### Property 2: Daily XP additivity

For any history, total day XP = 10 × (number of qualifying days); adding one session can only keep or raise its day's qualifying status. **Validates: Requirements 8.2, 3.4**

### Property 3: Streak bonus recurrence

For a run of N consecutive qualifying days, total bonus = `floor(N/7) × 50`; no bonus before 7; another at exactly 14, 21, ... **Validates: Requirements 8.3**

### Property 4: Run splitting

Inserting any non-qualifying day between two qualifying days makes the two segments independent streaks; current streak equals trailing run length ending today (or yesterday if today is not yet qualifying). **Validates: Requirements 8.4**

### Property 5: Longest-current bound and reference equivalence

`longest >= current` always; `computeStreaks` matches a brute-force enumeration of maximal qualifying runs. **Validates: Requirements 8.5**

### Property 6: Day attribution round trip and midnight split

For any UTC timestamp and IANA timezone, the stored `dayLocal` is the unique calendar day of that instant in the tz; recomputing yields the same value, and a session 1 minute before local midnight lands on the prior day. Additionally: for any session crossing local midnight, the sum of the two days' fragment minutes equals the session duration, each fragment lands on exactly one day, and no timezone change alters stored attributions. **Validates: Requirements 3.3, 8.9, 3.11, 3.12**

### Property 7: Timer exactly-once completion

Invoking the completion transition N ≥ 1 times (or after reload with `now >= targetEnd`) yields exactly one session for the run. **Validates: Requirements 5.5, 5.6, 5.7**

### Property 8: Pause and resume duration invariant

For any sequence of pauses/resumes with arbitrary gaps, the total active countdown equals the preset duration; reset yields zero sessions. **Validates: Requirements 5.2, 5.3**

### Property 9: Manual session validation

Generated valid sessions are accepted; generated invalid ones (duration ≤ 0, end in future) are rejected with field errors. **Validates: Requirements 3.2**

### Property 10: Checkpoint independence

Toggling any subset of the four checkpoint flags never changes the other flags. **Validates: Requirements 4.5, 4.6**

### Property 11: Sync idempotence and correction safety

Submitting the same daily summary N times, or replacing a day's minutes with any corrected value (higher or lower), always leaves D1 in the state defined by the current set of stored summaries: the ledger equals the deterministic recomputation from that set; no submission sequence can award XP twice for the same (user, day); a downward correction strictly never increases total XP. **Validates: Requirements 8.7, 8.8, 8.9, 15.4, 14.7**

### Property 12: Leaderboard deterministic ordering

For any generated entry set, ranking is total and deterministic: XP desc, then streak desc, then username asc. **Validates: Requirements 9.5**

### Property 13: CSV round trip

Exported CSV parsed back equals the source sessions, daily totals and exams (values and column schema). **Validates: Requirements 7.3, 7.4**

Edge-case example tests (not properties): 1440+-minute day sanity flag (3.7); corrupted timer record discard (15.6); duplicate subject name rejection (4.2); username-taken registration (1.2); invalid join code (10.3). Integration tests cover IndexedDB CRUD/migrations, auth, group membership, leaderboard response-shape privacy and rate limiting; E2E covers offline dashboard, timer-to-session and login-to-leaderboard flows (Requirements 16.1–16.4).

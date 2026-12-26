# Architecture

StudyQuest has two halves that can be used apart: a web app that keeps all study data on the device, and an API that knows only accounts and daily totals.

```
Browser                                              Cloudflare, one Worker
┌───────────────────────────────────────────┐        ┌──────────────────────────┐
│ Next.js app (static pages)                │ files  │ exported pages           │
│  features/ ── lib/calculations            │ ◄───── │  (free, no code runs)    │
│      │                                    │        ├──────────────────────────┤
│  lib/db (Dexie) ── lib/api (sync, client) │ /v1/*  │ API (Hono)               │
│      │                                    │ ─────► │  routes ── services      │
│  IndexedDB          service worker        │        │      │                   │
└───────────────────────────────────────────┘        │  D1 database             │
                                                     └──────────────────────────┘
```

The site and the API share one address and one deployment. Everything is built to stay within Cloudflare's free plan: pages are plain files, and an API request may use at most 10 ms of CPU time.

## The privacy boundary

|                     | Stored in                | Content                                                                               |
| ------------------- | ------------------------ | ------------------------------------------------------------------------------------- |
| Private study data  | IndexedDB, on the device | sessions, subjects, topics, notes, checkpoints, exams, preferences, timer, sync queue |
| Shared account data | D1, in the cloud         | users, sign-in sessions, friendships, groups, memberships, daily totals, XP ledger    |

One thing derived from studying crosses the line, and only when signed in: `{ day, tz, minutes }` for each day. There is no table or endpoint for anything else, and there must never be one. The request schemas reject unknown fields.

## Web app (`apps/web`)

- **Pages** are exported as static files (`output: 'export'`), so every page can be stored for offline use. A subject is addressed with a fragment (`/subjects/detail#…`), which browsers never send to a server.
- **`lib/db`** is the only code that writes to IndexedDB. Every write that touches several records is one transaction.
- **`lib/calculations`** and `packages/shared/src/calculations` hold pure functions for days, merged time, streaks and XP. Overlapping sessions never count twice.
- **`hooks/useLocalQuery`** re-reads a view when the tables behind it change, in any tab, and when the local day ends.
- **The timer** stores timestamps, not ticks. It survives reloads and sleep, and finishes once even with several tabs open.
- **A session keeps the day and timezone it was recorded in.** Travelling does not move past study time.
- **Sync** (`lib/api`, `features/sync`) compares daily totals with what the server last accepted and sends the differences, newest first. It keeps some of the daily allowance for today.
- **The service worker** is generated after each build (`scripts/build-sw.mjs`). It stores the pages, their data and their files under a name that belongs to that build, and never stores API responses.
- **Backups** (`features/settings/storage`) are JSON files with all local records. Restoring checks every record, adds what is missing and never changes what is there. A day counts as already sent only if its total still matches, so a damaged backup cannot erase an online score. Sessions longer than 48 hours count as damaged.
- **Response headers** for the pages are in `public/_headers`.

## API (`apps/api`)

- Every route needs a session unless it is listed as public. Every request body and query is checked with a Zod schema from `packages/shared`.
- **Passwords never reach the server.** Password hashing is slow on purpose and would exceed 10 ms, so the browser does it: scrypt (N=16384, r=8, p=5) in a Web Worker, salted with the username. The server receives only the resulting key and stores an HMAC of it, with a random salt and `PASSWORD_SECRET`. A stolen database is useless without that secret, and with it every guess still costs a full scrypt run. The costs: the server cannot check the password's length, the key must be protected in transit like a password, and signing in takes longer on a slow phone.
- **Session tokens** are random, live in an `HttpOnly` cookie for 30 days, and only their SHA-256 hash is stored.
- **CSRF**: a signed token must arrive both as a cookie and as a header on every request that changes something. Requests from other origins are refused first; `ALLOWED_ORIGINS` adds exceptions for development.
- **XP and streaks** are always computed by the server from the stored totals. Clients cannot send them. A correction of a past day recomputes what follows from it.
- **Concurrent updates** of one user are detected with `users.sync_version`; the losing request is repeated, so no total is lost.
- **Rate limits** use Workers rate limit bindings, per IP address and per user.
- **Errors** always have the form `{ "error": { "code", "message", "fields"? } }`.

- **Hours of the month** on leaderboards are added up from the stored daily totals when somebody asks for them. Nothing more is uploaded for it. The month is the current one in UTC, so that every row covers the same dates, and the response names it. Ranks still depend on XP, then streak.
- **What others can see** of a user: display name, username, rank, XP, current streak and the minutes studied this month. The profile page is not part of the API: it is worked out on the device, for its owner only, and works without an account.

Leaderboards are labelled "Self-reported": the server can check the plausibility of a total, not whether somebody really studied.

## Known limits

- The global leaderboard reads all users on each request. The free plan's 5 million rows per day therefore allow about 2,500 views per day with 2,000 users. The hours of the month add at most 31 rows for each user on the page.
- A long history reaches the server over several days, because a user can send 20 totals per day. The newest days go first, so the hours of the current month are complete within three days.
- A forgotten password cannot be reset, because StudyQuest has no email addresses. The study data on the device is not affected.
- Study data belongs to the browser and the address of the site. Moving to another device, browser or address takes a backup and a restore.
- Several devices on one account do not share study data. Each sends the totals it knows, and the last one sent counts for that day.
- Signing out needs a connection, because only the server can clear the cookie.
- Rate limits have windows of at most 60 seconds, so "5 registrations per day and address" from the design is 10 sign-in or registration attempts per minute instead.

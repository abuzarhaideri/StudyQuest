# Development Status — StudyQuest

## Current Phase: 1 — Project Foundation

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

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | pass, exit 0, 0 problems |
| Typecheck (shared, api, web, tests) | `npm run typecheck` | pass, exit 0 |
| Unit smoke | `npm run test:unit` | pass — 5/5 tests |
| Integration smoke | `npm run test:integration` | pass — 4/4 tests |
| Combined | `npm run test:unit:integration` | pass — 9/9 tests |
| E2e smoke | `npm run test:e2e` | pass — 1/1 (Chromium headless, dev server auto-started) |
| Format | `npm run format:check` | pass, all files formatted |
| Web build | `npm run build` | pass, exit 0, static routes `/` and `/_not-found` |

- **Task 1.5 — Cloudflare Next.js hosting route verification** (Requirements 13.11, structure §12) — *manual-assisted research, no adapter installed, nothing deployed*
  - Installed versions confirmed: `next@15.5.29` (declared `^15.1.0`), `react@18.3.1`, `react-dom@18.3.1`, `typescript@5.9.3`; wrangler not yet installed.
  - `@opennextjs/cloudflare@1.20.20` peer range (`next: >=15.5.29 <16 || >=16.4.5`, `wrangler: ^4.148.0`) — installed Next.js 15.5.29 satisfies it exactly.
  - Options evaluated: vinext (Cloudflare's new default recommendation but **beta**, compatibility gaps, `cf` CLI toolchain — not adopted), `@opennextjs/cloudflare` (**chosen** — matches design Key Decision 5), static export (viable **fallback**; StudyQuest needs no frontend SSR since the API is a separate Hono Worker), `@cloudflare/next-on-pages` (**deprecated/archived — rejected**).
  - Full version matrix, rationale, risks, decision rule and source URLs recorded in `docs/DEPLOYMENT.md`.
  - No change to design.md required: the evidence supports its `@opennextjs/cloudflare` assumption. The only new information is Cloudflare's vinext push, documented as a future re-evaluation item, not a design change.

### Verification Results (task 1.5)

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | pass, exit 0, 0 problems |
| Typecheck | `npm run typecheck` | pass, exit 0 |
| Unit tests | `npm run test:unit` | pass — 5/5 tests |

### Next

- 2.1 Dexie local database initialization

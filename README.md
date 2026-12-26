# StudyQuest

A study tracker for students and their friends: sessions, a focus timer, subjects with topic checkpoints, exams, streaks, XP and leaderboards. It installs as an app and works offline.

**Open it:** https://studyquest.letsstudy.workers.dev

**Your study data stays on your device.** Sessions, subjects, topics, notes, exams and analytics are stored in the browser's IndexedDB and never uploaded. An account is optional. With one, only the date, timezone and total minutes of each day are sent, to work out XP, streaks and the hours of the month for the leaderboards.

## Run it locally

You need Node.js 20.19 or newer. No Cloudflare account is needed.

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # then put any random strings in the two secrets
npm run db:migrate:local
```

Then start both parts, each in its own terminal:

```bash
npm run dev:api   # API with a local database, http://localhost:8787
npm run dev       # web app, http://localhost:3000
```

The web app also runs without the API; only accounts, friends, groups and leaderboards are missing then. The service worker (offline use, installation) exists only in production builds. To try one, exactly as it is hosted, stop `npm run dev` and run `npm run preview`, then open http://localhost:8787.

### Demo with a fictional student

```bash
npm run build   # once, and again after changes
npm run demo
```

Open http://localhost:8790/demo.html. It fills the app with eleven months of invented study data of Riya, who prepares for JEE Main, and signs in as her. The demo has its own address, browser storage and temporary database, so your own data stays as it is. Opening the page again starts over with data up to that moment; Ctrl+C stops it and removes the database.

## Check your changes

| Command                    | What it does                                                    |
| -------------------------- | --------------------------------------------------------------- |
| `npm run lint`             | ESLint                                                          |
| `npm run typecheck`        | TypeScript in all packages and tests                            |
| `npm run format:check`     | Prettier (`npm run format` fixes)                               |
| `npm run test:unit`        | Calculations, timer, CSV, API client                            |
| `npm run test:integration` | Local database, sync queue, and the API against a real local D1 |
| `npm run test:e2e`         | Browser tests against the whole site as it is hosted            |
| `npm run build`            | Production build of the site                                    |

The browser tests need Chromium once: `npx playwright install chromium`. They use port 8788; `E2E_PORT` changes it. Stop `npm run dev` before building or running them, because both use the same build folder.

## Where things are

```
apps/web             Next.js web app
apps/api             Hono API and the configuration for hosting everything on Cloudflare
packages/shared      types, constants, request schemas and calculations used by both
database/migrations  D1 schema, applied in order
tests                unit, integration and browser tests
docs                 architecture, deployment, status and security review
```

- [Architecture](docs/ARCHITECTURE.md)
- [Deployment](docs/DEPLOYMENT.md), on Cloudflare's free plan
- [Security and privacy review](docs/SECURITY_REVIEW.md)
- [Status](docs/DEVELOPMENT_STATUS.md)

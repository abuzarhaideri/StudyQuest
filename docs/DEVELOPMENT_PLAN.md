# Development Plan — StudyQuest

Phased implementation, local study experience first, cloud features later.

- **Phase 1** — Project foundation: monorepo scaffold, Next.js + Tailwind setup, shared package, test tooling, Cloudflare hosting-route verification.
- **Phase 2** — Local database: Dexie initialization, schema v1, repositories, migration tests.
- **Phase 3** — Core study features: calculation modules, focus timer, session/subject/topic/exam UI, dashboard.
- **Phase 4** — Gamification and analytics: qualifying days, XP, streaks, sync summaries, charts, CSV export.
- **Phase 5** — Backend and authentication: Hono middleware stack, D1 migrations, auth, profiles.
- **Phase 6** — Groups and leaderboards: friends, groups, join codes, leaderboards, summary sync.
- **Phase 7** — PWA and interface completion: responsive layout, themes, service worker, offline support.
- **Phase 8** — Verification and deployment preparation: full test gate, security/privacy review, a11y, deployment docs.

The authoritative task list lives in the spec (`tasks.md`); this document tracks the plan at a high level. Each task is complete only when its stated verification criteria actually pass.

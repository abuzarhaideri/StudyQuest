# Deployment — StudyQuest

> Adapter decision (task 1.5) is recorded below. Full deployment runbooks are completed in task 8.7.

## Hosting Architecture (decided in task 1.5)

- **Frontend:** Next.js 15 App Router app deployed to **Cloudflare Workers via the OpenNext Cloudflare adapter (`@opennextjs/cloudflare`)**, using the Workers **Node.js runtime** (not the Edge runtime) and Workers static assets.
- **API:** separate Cloudflare Worker (Hono), `DB` (D1) and `RATE_LIMIT` bindings.
- **Database:** Cloudflare D1; migrations in `database/migrations/`, applied with `wrangler d1 migrations apply`.

### Why `@opennextjs/cloudflare`

1. It is the supported, non-beta path for server-rendered Next.js on Cloudflare Workers, and it is the adapter assumed by the approved design (Key Decision 5).
2. The installed Next.js version satisfies the adapter's peer range exactly (see matrix below).
3. It runs the full Node.js runtime with `nodejs_compat`, supporting App Router, route handlers, SSR, middleware, ISR, PPR and `'use cache'` — leaving room for future server-side frontend features without a hosting re-architecture.
4. It integrates with Workers bindings and Wrangler, the same toolchain as the Hono API (single `wrangler` workflow for both Workers).

## Version Matrix (consulted 2026-02, task 1.5)

| Component | Installed / required | Source of truth |
|---|---|---|
| Next.js (resolved in repo) | **15.5.29** (declared `^15.1.0` in `apps/web/package.json`) | `npm ls next` |
| React / React DOM | 18.3.1 | `npm ls react react-dom` |
| TypeScript | 5.9.3 | `npm ls typescript` |
| `@opennextjs/cloudflare` (latest) | 1.20.20 — peer deps: `next: >=15.5.29 <16 \|\| >=16.4.5`, `wrangler: ^4.148.0` | `npm view @opennextjs/cloudflare` |
| OpenNext supported Next.js versions | "All minor and patch versions of Next.js 16 and the latest minor of Next.js 15"; Next.js 14 EOL | opennext.js.org/cloudflare |

**Compatibility verdict:** installed Next.js **15.5.29** is exactly the minimum of the supported 15.x minor, so `@opennextjs/cloudflare@1.20.20` is compatible today. ⚠️ The 15.x floor moves with Next.js security releases — before any deployment, re-run `npm view @opennextjs/cloudflare peerDependencies` and keep the resolved Next.js at or above that floor (pin `next` in `apps/web/package.json` if needed). Wrangler must be `^4.148.0` when installed (not yet installed at time of writing).

### Options evaluated

#### a) vinext (Cloudflare, Vite-based Next.js reimplementation)

Cloudflare's Workers docs now present vinext as the **default recommended** way to run Next.js on Workers, but the same docs state **vinext is in beta** and require a compatibility check (`npx vinext check`) plus a review of the compatibility dashboard before adopting it for a production application. It aims to support Next.js 14+, supports App Router, RSC, Server Actions, SSR, ISR, middleware, static export and Workers bindings, but notes "known compatibility gaps in newer App Router behavior". It also uses `cloudflare.config.ts` and the `cf` CLI instead of Wrangler — a different toolchain from the Hono API's Wrangler workflow.

**Decision: not adopted now.** Beta status, documented App Router compatibility gaps, and the split toolchain outweigh its advantages for a project whose frontend is a client-heavy local-first PWA. Re-evaluate when vinext exits beta and its compatibility dashboard shows full green for the Next.js version in use.

#### b) `@opennextjs/cloudflare` (chosen)

See rationale above. Deploy target: Workers with static assets, Node.js runtime (`nodejs_compat` compatibility flag), Wrangler ≥ 4.148.0. Incremental cache (only needed if ISR is ever used) via a KV binding or an external cache provider — not needed initially since the frontend is client-rendered and local-first.

#### c) Static export (`output: 'export'`) — **fallback**

Architecturally viable for StudyQuest because all private data is client-side (IndexedDB) and all server work lives in the separate Hono API. Limitations: no SSR, no ISR, no middleware, no Server Actions, no dynamic (per-request) route handlers — `app/api/*` routes are excluded from static builds entirely. Served as plain static assets from Workers (or Pages) with `_redirects`/`_headers` handling. **Fallback if the OpenNext adapter becomes incompatible or problematic**; also the simplest escape hatch since nothing in the approved design requires frontend server-side rendering.

#### d) `@cloudflare/next-on-pages` — **deprecated, do not adopt**

The package is deprecated and its repository is archived (GitHub warning: "The @cloudflare/next-on-pages package is deprecated and this repository is archived"). It only supported the Edge runtime with restricted Node.js APIs and an incomplete Next.js feature set. Do not use for any StudyQuest deployment.

### Risks

- OpenNext 15.x floor rises with security releases → keep Next.js updated to the latest 15.5.x patch (or move to Next 16, which is fully supported).
- Cloudflare is steering toward vinext as its long-term Next.js story; OpenNext remains maintained and is the mature choice today, but re-verify status at deployment time (task 8.7).
- Wrangler peer requirement `^4.148.0` must be respected when the API Worker tooling is installed (task 5.1).

### Deployment decision rule (gate for tasks 8.7–8.9)

1. Re-check `npm view @opennextjs/cloudflare peerDependencies` vs the resolved `next` version.
2. If incompatible and a compatible pair cannot be achieved, fall back to static export (option c).
3. No deployment, Cloudflare resource creation, or paid infrastructure without explicit user approval.

## Sources consulted (task 1.5)

- OpenNext Cloudflare adapter docs — supported runtimes, features, Next.js versions: https://opennext.js.org/cloudflare
- Cloudflare Workers docs — Next.js framework guide (vinext recommendation, beta status, feature table): https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/
- Cloudflare Workers docs — Vercel-to-Workers Next.js migration (vinext, Next 14+ aim, `npx vinext check`): https://developers.cloudflare.com/workers/static-assets/migration-guides/vercel-to-workers/nextjs/
- Cloudflare blog — OpenNext adapter announcement for Workers: https://blog.cloudflare.com/deploying-nextjs-apps-to-cloudflare-workers-with-the-opennext-adapter/
- Cloudflare blog — vinext introduction / Vinext 1.0: https://blog.cloudflare.com/vinext-nextjs-on-vite/
- cloudflare/next-on-pages repository (deprecated/archived warning): https://github.com/cloudflare/next-on-pages
- Cloudflare Pages docs — deploy a static Next.js site: https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/
- `npm view @opennextjs/cloudflare` (version 1.20.20, peer dependency ranges) and `npm ls next react react-dom typescript` in the workspace.

## Local Development

```bash
npm install
# API: wrangler dev with local D1 (no Cloudflare credentials required)
# Web: local dev server, NEXT_PUBLIC_API_BASE_URL pointed at wrangler dev
```

## Production

- Deploy via Wrangler; apply migrations with `wrangler d1 migrations apply`.
- Secrets stored with `wrangler secret put` only; never committed.
- **No deployment or paid infrastructure without explicit user approval.**

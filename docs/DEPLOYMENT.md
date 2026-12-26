# Deployment

StudyQuest runs on Cloudflare as one Worker with one D1 database, on the free plan. **It has been online since 2026-12-27 at https://studyquest.letsstudy.workers.dev**, in a Cloudflare account that is used for nothing else. The steps marked ☁ need that account.

| Part     | Runs as                                         | Configuration              |
| -------- | ----------------------------------------------- | -------------------------- |
| Web app  | static files of the Worker, from `apps/web/out` | `apps/web/public/_headers` |
| API      | code of the same Worker, for `/v1/*` only       | `apps/api/wrangler.toml`   |
| Database | D1, bound as `DB`                               | `database/migrations`      |

## What it costs

Nothing, as long as the account stays on the **Workers Free** plan. When a limit is reached, requests fail until it resets; there is no bill. Do not choose the paid plan, and do not add a payment method. According to Cloudflare's product page none is needed. If the sign-up asks for a card anyway, stop there.

| Free limit                          | What it means here                                                                                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 10 ms CPU time per API request      | Measured online with an almost empty database: 1 ms in the middle, 7 ms at most, for registering and for sending a day's total. Locally 2 to 5 ms with 2,000 users |
| 100,000 API requests per day        | Pages and other files do not count. Above it, accounts and leaderboards stop until midnight UTC; studying continues                                                |
| 5 million rows read per day (D1)    | A leaderboard view reads one row per user, plus up to 31 for each user on the page                                                                                 |
| 100,000 rows written per day (D1)   | Sending one day's total writes a handful of rows                                                                                                                   |
| 500 MB per database, 7 days of undo | Far more than daily totals need                                                                                                                                    |

The limits are from Cloudflare's documentation as of December 2026. Cloudflare can change or end free services. Two things soften that: users can move their study data with a backup, and the site is plain files plus a small API.

## First deployment

Done on 2026-12-27; kept for a preview or a new start. The keys were set with the first upload (`npx wrangler deploy --secrets-file <file outside the project>`), so there was no time without them. A new `workers.dev` name needs a few minutes until its certificate works.

Run everything in `apps/api`, after `npm install` in the project folder.

1. ☁ **Sign in and create the database.**

   ```bash
   npx wrangler login
   npx wrangler d1 create studyquest
   ```

   Put the printed id into `database_id` in `wrangler.toml`. The id is not a secret.

2. **Check the name.** The site will be at `https://<name>.<account>.workers.dev`, with `name` from `wrangler.toml`. Choose it now: study data in the browser belongs to the address, so after a change every user has to move their data with a backup. The `<account>` part is shared by all Workers of an account and can only be changed for all of them at once, which breaks the addresses of the others. Look at the list of Workers in the dashboard first. StudyQuest therefore gets an account of its own. If the account has other Workers, make sure that none uses the same `namespace_id`s for `[[ratelimits]]`.

3. **Create the two secrets and keep a copy of the second one.**

   ```bash
   openssl rand -base64 32   # SESSION_SECRET
   openssl rand -base64 32   # PASSWORD_SECRET
   ```

   | Secret            | If it is lost or changed                                                   |
   | ----------------- | -------------------------------------------------------------------------- |
   | `SESSION_SECRET`  | Nothing happens. Open pages fetch a new CSRF token                         |
   | `PASSWORD_SECRET` | **Nobody can sign in any more, for good.** Cloudflare never shows it again |

   Store `PASSWORD_SECRET` in a password manager or on paper, not in this project.

4. ☁ **Create the tables, deploy, and set the secrets.**

   ```bash
   npx wrangler d1 migrations apply studyquest --remote
   npm run build --workspace @studyquest/web --prefix ../..
   npx wrangler deploy
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put PASSWORD_SECRET
   ```

   Until both secrets are set, signing in answers with 503.

5. ☁ **Try it.**
   - `/health` answers `{"status":"ok"}`.
   - Register, add a session, and see the total on the leaderboard after a refresh.
   - In the browser's developer tools, `sq_session` is `HttpOnly` and `Secure`, and the page has the headers from `_headers`.
   - Install the app, go offline, and open the dashboard.
   - Sign in on the oldest phone you can find. The password step runs on the phone and has only been timed on a fast laptop.
   - In the Cloudflare dashboard, look at the Worker's CPU time. It should stay well below 10 ms.
   - Send more than ten wrong sign-ins within a minute. The answer must become 429, which shows that the rate limits work on the free plan. (It did on 2026-12-27, at the eleventh.)

## Later deployments

- Check with `npx wrangler whoami` that you are signed in to the StudyQuest account. `account_id` in `wrangler.toml` prevents a deployment to another one.
- Run all checks from the [README](../README.md#check-your-changes) first.
- Order: migrations, then the web build, then `wrangler deploy`. Add new migration files; never change one that was applied.
- `wrangler deploy` uploads whatever is in `apps/web/out`. Always build right before it.
- Open pages offer the new version by themselves.
- `npx wrangler rollback` returns to the previous version of both parts. Migrations are not undone by it.

## Saving the accounts

Study data is not in the cloud, so only accounts, friends, groups and scores can be lost here. D1 can go back up to 7 days by itself. For anything older, save a copy now and then, and before every migration:

```bash
npx wrangler d1 export studyquest --remote --output ~/studyquest-$(date +%F).sql
```

The file contains usernames and password hashes. Keep it private and out of this project.

## Preview environment

Create a second database, then add an `[env.preview]` section to `wrangler.toml`. Bindings and variables are not inherited, so repeat all of them: `assets`, `d1_databases`, `ratelimits` with other `namespace_id`s, and `vars`. Deploy with `--env preview` and set both secrets for it as well. Never point a preview at the production database.

## If Cloudflare is no longer an option

The web app can be served by any host for static files, though without accounts. For the API, the best free alternative found was Vercel Hobby (non-commercial use only) with a Turso database. The database code in `apps/api/src/utils/sql.ts` and the rate limits would have to be adapted. This has not been tried.

## Why not a Next.js adapter

An earlier plan used `@opennextjs/cloudflare`. It was dropped because all pages are static: exported files are free to serve, need no second Worker, and do not depend on an adapter that requires newer Node.js and wrangler versions than this project.

# Security and privacy review

Task 8.4. Every line was checked by running something, unless it says "read".

- **Main review, 2026-12-25.** Done by a reviewer who had not written the code, against a running copy of the API and the web app. Its findings were verified separately and fixed.
- **After the move to free hosting, 2026-12-26.** The password step, the single Worker, offline page data and backup restore are newer than the main review. They were reviewed independently, by reading and partly by running them, together with the monthly hours on leaderboards. One finding of low severity: a damaged session length in a backup could fill years with study time and replace correct online totals. Fixed: sessions longer than 48 hours are left out. The column "Still holds" says how the older result was confirmed for the current code.

## Privacy

| Check                                    | Result                                                                                                                                                                                | Still holds                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| No private record type in D1             | The seven tables hold accounts, sign-in sessions, friendships, groups, memberships, `{ day, tz, minutes }` and XP. No column for sessions, subjects, topics, notes, exams or settings | Yes: later migrations add only `users.xp_total`         |
| What the browser sends                   | Only `{ day, tz, minutes }` leaves the device. No names or notes in any address, body or `Referer`                                                                                    | Yes: `full-stack.spec.ts` records all requests          |
| Subject ids in addresses                 | They reached the web host in `?id=…`                                                                                                                                                  | Fixed: now a `#` fragment, tested in `subjects.spec.ts` |
| Fields in API responses                  | Other people appear only with username, display name, XP, streak, rank and, since the redesign, the minutes studied this month. Join codes go to group owners only                    | Yes: API suites                                         |
| Service worker cache and browser storage | No API response is cached. `localStorage` has only the account's id and send counters                                                                                                 | Yes: `pwa.spec.ts`                                      |
| Deleting an account                      | All rows of the user in all seven tables are gone at once                                                                                                                             | Yes: API suites                                         |
| Deleting local data                      | A total that was being sent at that moment could come back as 0 minutes and erase a score                                                                                             | Fixed, with a test in `web-sync.test.ts`                |
| Restoring a backup                       | Nothing is uploaded, and lost sessions never become 0 minutes online                                                                                                                  | New: `backup-restore.test.ts`, `settings.spec.ts`       |

## Accounts and requests

| Check                                        | Result                                                                                                         | Still holds                                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Passwords                                    | The password itself never leaves the browser. The server stores a salted HMAC of the derived key               | New: `passwordKey.test.ts`, `api-auth.test.ts`, `full-stack.spec.ts`                        |
| Cookies                                      | `sq_session` is `HttpOnly`, `Secure`, `SameSite=Lax`. Only the hash of the token is stored                     | Yes: API suites                                                                             |
| CSRF on every request that changes something | 15 routes with 8 kinds of invalid token or origin each: all 120 refused                                        | Yes: API suites                                                                             |
| Other origins                                | Nine foreign or similar-looking origins refused                                                                | Changed: the site's own origin is always allowed. A foreign one was tried again and got 403 |
| Sign-in required by default                  | Every route except health, CSRF, register, login and logout answers 401                                        | Yes: API suites                                                                             |
| Other people's groups and requests           | Outsiders get 404, members get 403 for owner actions                                                           | Yes: API suites                                                                             |
| Usernames revealed by sign-in                | Same answer for an unknown name and a wrong password. Registration does show that a name is taken, as required | Answer: yes. The timing comparison was not repeated                                         |
| Sessions                                     | A planted cookie is replaced at sign-in; signing out, expiry and account deletion end the session              | Yes: API suites                                                                             |
| SQL                                          | All statements are constant text with bound values                                                             | Yes: source-scan test                                                                       |
| Invalid and oversized input                  | 400 or 413 with the standard error, never 500                                                                  | Yes: API suites                                                                             |
| XP or streaks sent by a client               | Refused as an unknown field                                                                                    | Yes: API suites                                                                             |
| Rate limits                                  | They work, but could be avoided with changing IPv6 addresses                                                   | Fixed: counted per /64 network, tested                                                      |

## Secrets, logs and headers

| Check                         | Result                                                                                                                            | Still holds                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Secrets in the project        | None in the files or the git history                                                                                              | Files searched again on 2026-12-26, with the built site          |
| Logs                          | A forced failure logged the route and the database's message, not the request's content                                           | Not repeated                                                     |
| Vulnerable packages           | `npm audit --omit=dev`: 0                                                                                                         | Run again on 2026-12-26                                          |
| Response headers of all pages | `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, and a CSP against framing, plugins and foreign forms | Now from `public/_headers`; checked on the local Workers runtime |

## Accepted risks

- **The derived key works like a password** if somebody can read it in transit. HTTPS protects it, as it would the password.
- **The server cannot check the length of a password.** Somebody who bypasses the web app can give their own account a weak one.
- **`PASSWORD_SECRET` cannot be replaced.** If it is lost, nobody can sign in again. If it leaks together with the database, guessing passwords becomes possible at the cost of one scrypt run per guess.
- **The CSP has no `script-src`.** It would not stop injected scripts. No way to inject one was found; React escapes all text.
- **Study time is self-reported.** The API can only refuse impossible totals.

Whether the rate limits work on Cloudflare's free plan can only be checked after the first deployment, see [Deployment](DEPLOYMENT.md#first-deployment).

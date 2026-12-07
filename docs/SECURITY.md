# Security (say these on the call)

Every database rule below is proven by tests on Postgres (`supabase/tests/`, 11 refused attacks, 0 failures).
Free tiers only: Supabase, Vercel, GitHub, Cloudflare Turnstile.

## 1. Who can write what
| Actor | Can read | Can write | How it's enforced |
|---|---|---|---|
| Anyone (public anon key) | Live jobs, listed companies | **Nothing directly** | RLS + revoked grants. The anon key ships to browsers, so it is read-only |
| Anonymous visitor via our site | same | Apply, subscribe, report a job, apply-click | Server Action: Turnstile check, zod, rate limit by hashed IP, then a server-only client writes |
| Signed-in user | Their own saved jobs, applications they sent | Save/track jobs, post jobs, edit their company's one-liner | Their own session, under RLS. Triggers decide job status and guard company identity |
| Employer | Applications to their own jobs, their resumes (signed URL) | Own jobs only | RLS + triggers |
| Admin | Everything | Approve/reject, opt-outs | `profiles.role = 'admin'`, checked in the database and on the server; every action logged in `admin_actions` |
| Daily job (GitHub Actions) | Everything | Jobs, companies, runs, digests | Service role key, stored only as a GitHub secret |

## 2. Trust decisions live in the database
- Direct-post status is set by a trigger from the poster's confirmed email domain. The browser can't choose `live`.
- Non-admins can't change a company's domain, ATS, verification, opt-out, logo or GitHub data (trigger).
- Nobody can promote themselves to admin. Employers can't post for companies they don't own.

## 3. Abuse protection
- **Cloudflare Turnstile** (free, privacy-friendly CAPTCHA) on every public form: apply, subscribe, report, sign-in, post.
- **Rate limits** in Postgres (`check_rate_limit`, server-only): apply 5/hour, subscribe 3/hour, report 10/hour,
  sign-in links 5/hour per hashed IP. Employers: 10 posts/day. Supabase Auth adds its own email rate limits.
- **Never twice:** one application per email per job, no repeated alerts, permanent email suppression.

## 4. Untrusted content
- ATS job HTML is sanitized on ingest (allowlist: p, ul, ol, li, strong, em, a, h2-h4, br; links get
  `rel="nofollow noopener noreferrer"`). Employer descriptions are plain text with a tiny formatting subset, escaped on render.
- The ingest only talks to fixed ATS hosts (`lib/ats/http.ts`): Ashby, Greenhouse, Lever, SmartRecruiters, Workable's documented endpoint, and `{name}.recruitee.com` (one label, letters, digits and hyphens). It follows at most one redirect, and only to another allowed host over https. Tests prove lookalike hosts, `http://`, extra subdomain labels and the cloud metadata address are refused before any request. Board names read from our own company list are pattern-checked before they go into a URL.
- `jobs.pay_usd` and `jobs.card_key` are derived values on a table a poster can update: a trigger recomputes pay and refuses a client-supplied card key (SQL test 18).
- Apply URLs must be https and on the ATS or company domain. Logos come only from the company domain, not from user input.
- Ingest only calls fixed ATS hostnames with timeouts and a response size cap. No user input is ever fetched by the server (no SSRF).

## 5. Files
- Private `resumes` bucket, PDF only, 5 MB max, checked by MIME and by the `%PDF` file signature on the server.
- Path `<job_id>/<uuid>.pdf` (no user-chosen names). Opened only by the job's poster through a signed URL that expires
  in 10 minutes and downloads as an attachment, so the PDF never runs in our site's origin.

## 6. Auth and sessions
- Supabase magic links with PKCE (from the starter), email confirmation on, link expiry 15 minutes, redirect URLs
  limited to the Vercel domain and localhost. Session cookies are httpOnly, refreshed in middleware.
- Admin pages check the role on the server and are `noindex`.

## 7. Secrets
- Browser gets only `NEXT_PUBLIC_SUPABASE_URL`, the anon key and the Turnstile site key.
- Service role key: Vercel (server-only env, used by one module `lib/supabase/admin.ts` that imports `server-only`)
  and GitHub Actions secrets. Never `NEXT_PUBLIC_`. A CI check fails the build if it appears in client code.
- `.env*` gitignored. GitHub secret scanning + push protection on. Claude Code is denied reading `.env*`.

## 8. HTTP headers (next.config)
Content-Security-Policy (self, Supabase, Turnstile, Vercel Analytics only; `frame-ancestors 'none'`),
Strict-Transport-Security, X-Content-Type-Options nosniff, Referrer-Policy strict-origin-when-cross-origin,
Permissions-Policy (camera, microphone, geolocation off). External links open with `noopener noreferrer`.
Known limitation: script-src keeps 'unsafe-inline' because Next.js needs it; a nonce-based CSP is the next step, traded off against static rendering.

## 9. Supply chain and CI
- `.github/workflows/ci.yml` on every push: typecheck, lint, unit tests, `npm audit --audit-level=high`, secret-in-client grep.
- Dependabot alerts on. Lockfile committed. Only the packages in SPEC §2.

## 10. Privacy
- We store the minimum. IPs are never stored raw (salted SHA-256, deleted after 2 days).
- Applications and resumes are deleted after 180 days (`purge_old_data`, run by the daily job).
- Unsubscribe is one click and permanent. Companies can ask to be removed. `/privacy` says all of this in plain words.

## 10b. Cache refresh endpoint
- `POST /api/revalidate` expires the cached feed and job pages. The daily ingest calls it after every run, so changes
  made outside the app (ingest, migrations, SQL) show up at once instead of after the 1 h cache.
- POST only (GET returns 405). The secret travels only in the `x-revalidate-secret` header, never in the URL, and is never logged.
- Compared in constant time (both sides SHA-256 hashed, then `timingSafeEqual`). Missing or wrong secret, or no
  `REVALIDATE_SECRET` configured: a bare `401 {"ok":false}` with no detail (fails closed).
- Rate limited before the secret is checked: 30 requests/hour per salted IP hash via `check_rate_limit`, so guessing is capped.
- The worst a caller with the secret can do is make the next visitors wait for a fresh read. Nothing is written.
- Secret lives only in Vercel (server env) and GitHub Actions secrets. Never `NEXT_PUBLIC_`.

## 10c. Editing, reopening and sign-in links
- Reopen and edit are decided by the guard trigger, not the app: a closed role returns to `live` only if it was live
  before, the poster's email still proves the domain and no live twin exists; otherwise `pending`. An edit to title,
  role family, description, location, workplace or salary of a live role is treated like a new post: stays live only
  for a verified domain without a duplicate, else back to `pending`. Rejected roles stay rejected. `source` is decided
  on the old row, so a poster cannot change it to skip the rules. (migrations 0007, 0008; tests 06, 07)
- Close, reopen and edit share a budget of 30 changes per hour per signed-in user (`check_rate_limit`).
- The closed-job stub (public) never shows a direct role that was never live.
- Sign-in links are built from the fixed `NEXT_PUBLIC_SITE_URL`, not the Host header. Without it production refuses to send.

## 10d. Testing (read this before running e2e)
- There is ONE Supabase project and it is production. Tests must not write to it by accident.
- `npm test` (unit) and `npm run test:e2e` are read-only: feed, filters, sort, login (the send is stubbed) and every
  other spec that only reads.
- Specs that write (`dashboard.spec.ts`, `post-publish.spec.ts`) create a throwaway `e2e-...@gmail.com` user, a company
  and a role, and delete them afterwards. They refuse to run unless `E2E_ALLOW_WRITES=1` is set
  (`npm run test:e2e:write`), and print why when skipped. A personal-email post is always `pending`, so the role is never
  public; tests also assert it never goes live.
- SQL tests (`supabase/tests/`) run only on a local scratch database. They fake the auth schema and insert rows; never run
  them against Supabase.

## 10e. Admin console
- `/admin` redirects signed-out visitors to login and non-admins to `/` (server side). That is convenience: the guard is the database.
- Every admin write is ONE `security definer` function (`admin_approve_job`, `admin_reject_job`, `admin_resolve_report`, `admin_set_company_opt_out`) that checks `is_admin()`, changes the row and inserts the `admin_actions` row in the same transaction. Reads that need joins (`admin_review_queue`, `admin_audit_log`, `admin_pending_count`) check it too. EXECUTE is revoked from anon/public.
- The poster email is read from `auth.users` only inside those functions, so only admins see it. `rejection_reason` is written only by `admin_reject_job`; the guard trigger resets it on any poster update. The poster sees the reason on their own dashboard.
- Admin accounts: the first one is made by a data change (SQL Editor). Since 0025 an admin can also make or remove another admin from the Users tab (`admin_set_admin`): never yourself, never when it would leave no admin, never a suspended user. This replaces the old rule "admins are made only in SQL" (Sai asked for it, FIX_QUEUE 39). Tests: `supabase/tests/08_admin_checks.sql`, `20_admin_v2_checks.sql`.

### Admin console v2 (FIX_QUEUE 39, migration 0025)
- **Same pattern:** every new function (`admin_overview`, `admin_review_queue_v2`, `admin_review_bulk`, `admin_jobs`, `admin_close_job`, `admin_reopen_job`, `admin_users`, `admin_set_admin`, `admin_suspend_user`, `admin_unsuspend_user`, `admin_blocklist`, `admin_block`, `admin_unblock`) is `security definer`, starts with `is_admin()`, writes its `admin_actions` row in the same transaction, and has EXECUTE revoked from anon/public. Reasons are required (1-300 characters) for reject, close, reopen, suspend and unsuspend. The server actions only show fixed text for a short list of known refusals; no database message reaches the page.
- **Suspension is enforced in the database,** not the app: `profiles.suspended_at` plus trigger `enforce_not_suspended` on `jobs`, `applications`, `saved_jobs` and `saved_searches` (insert/update; applications are checked by the applicant id on the row because the server writes them with the service role). A suspended user cannot lift it or set it on anyone: `guard_profile_update` refuses any change to `role` or `suspended_*` made as the `authenticated` or `anon` role; only the admin functions (which run as the function owner) can. Already-live roles of a suspended user stay live until an admin closes them; the admin sees the user's posts in the Users tab.
- **Admin-closed jobs stay closed:** `jobs.closed_by_admin` is set only by `admin_close_job`. Trigger `keep_admin_closed` (fires last) restores status/closed_at and the flag on every other writer: the ingest (service role), the poster, and even an admin's plain UPDATE. Only `admin_reopen_job` clears it.
- **Blocklist:** rows in `email_suppression` with `reason = 'blocked'` (an address, or `@domain`). Trigger `auth_users_block_blocked` refuses new sign-ups from them; `jobs_a_blocked` refuses posting by an existing account. It never blocks an admin address/domain, a whole free-mail provider, or overwrites a bounce/unsubscribe record. It does not delete accounts or stop an existing user signing in (suspend for that). `is_email_blocked` is not executable by API roles.
- **Reo banner clicks:** the `banner_clicks` table has no insert path for the browser. The `logBannerClick` server action checks the placement against a fixed list, rate-limits with a salted IP hash (60 an hour) and inserts with the service role; no IP, user agent or user id is stored. Only admins can read it.
- **Security review (0025), what was changed and what is accepted:** changed: reopening a never-approved direct role sends it back to review, approving refuses a suspended or blocked poster, the blocked-poster trigger also fires on UPDATE, bulk review counts real failures separately from "already handled", `keep_admin_closed` only trusts an admin function that set a transaction-local flag. Accepted and documented: (1) suspension covers writes made with the account (post, edit, apply while signed in, save); a suspended person can still apply anonymously, file a report or subscribe, and can make a new account, so the blocklist (address or domain) is the real remedy for abuse; their live roles stay live until an admin closes them. (2) `logBannerClick` has no Turnstile: it is a metric, not a form. It is validated, rate-limited at 60 an hour per salted IP hash and stores nothing about the visitor; counts can be inflated by one person, which is accepted. No retention job yet (rows are 3 columns). (3) Blocking `@evil.dev` does not cover subdomains or plus-aliases at free-mail providers; add each address. (4) An admin-closed job cannot be repaired in the SQL editor with a plain UPDATE; use `admin_reopen_job` (as an admin session) or clear `closed_by_admin` with the service role after dropping the trigger deliberately.
- **Known gap:** the last-admin check inside `admin_set_admin` is defence in depth: with the self rule it cannot be reached through the function (a second admin must exist for anyone else to be removed). Tests prove the self rule fires first (message-checked).

## 10f. My jobs
- `applications.status` is changed only by `set_application_status()` (security definer; UPDATE on the table stays revoked). The poster of that job (or an admin, audited) sets employer statuses; only the applicant sets `withdrawn`. The status is validated before any lookup, and "not found" is the answer for both a missing and a foreign application.
- Candidates read their own data through `my_applications()` and `my_saved_jobs()`, which filter on `auth.uid()` and return no applicant data and no employer notes (none exist). A title is returned only if the role was ever public, so saving a hidden role's UUID reveals nothing.
- Status changes have their own budget (200/h per user); save, stage and withdraw share 60/h. Tests: `supabase/tests/09_applications_status_checks.sql`.

## 11. Operations
- The daily job fails loudly (GitHub emails the owner) if more than 30% of boards fail or a run finds 0 live jobs.
- Supabase Security Advisor run before launch, all warnings fixed or explained.
- Errors shown to users are generic; details go to server logs only.

## Supabase Advisor triage (7 Dec 2026)
Security Advisor first showed 40 warnings. Migration 0016 fixed what is ours (trigger-only functions are private, `poster_owns_domain`
is closed to anon, new functions are private by default). Migration 0017 closed `confirm_subscription` and `unsubscribe`, which nothing
uses until email alerts exist. **20 warnings remain. All are intended.** Test `14_function_grants_checks.sql` pins the result.

Why they remain: Supabase lists every SECURITY DEFINER function that a signed-in or anonymous role can call over the API. These are the API,
or Row Level Security needs them. Each one checks the caller itself.

**Callable by anon and signed-in users (4 functions, 8 warnings)**
| Function | Why it must stay |
|---|---|
| `is_admin()` | Called inside the public `jobs_read` / `companies_read` policies while anon reads the feed. It only answers about the caller. |
| `company_listed(uuid)` | Called inside the public `jobs_read` policy. Returns whether a company has not opted out: public data. |
| `closed_job_stub(uuid)` | Powers the "this job has closed" page for old links. Returns a title and company name only. |
| `last_ingest_at()` | Shows "last checked" on the board and /about. Returns one timestamp. |

**Callable by signed-in users only (11 functions, 11 warnings)**
| Function | Why it must stay |
|---|---|
| `admin_pending_count`, `admin_review_queue`, `admin_approve_job`, `admin_reject_job`, `admin_resolve_report`, `admin_set_company_opt_out`, `admin_audit_log`, and the 0025 set listed under Admin console v2 | The admin console. Each starts with `is_admin()` and refuses anyone else; every action is written to the audit log. |
| `my_applications()`, `my_saved_jobs()` | The /me pages. Rows are filtered by `auth.uid()`. |
| `set_application_status(uuid, text)` | Lets a poster move an applicant through the stages. Checks the poster owns the job and enforces the allowed transitions. |
| `poster_owns_domain(uuid)` | Used by the policies and triggers that decide whether a poster's job goes live or to review. Closed to anon in 0016. |

**Auth setting (1 warning):** *Leaked password protection disabled.* Not applicable: sign-in is by magic link only, so no password exists to leak.
(The setting is also a Pro-plan feature.)

Fixed and no longer listed: `block_suppressed_signup`, `cap_direct_posts`, `guard_company_update`, `guard_direct_jobs`, `handle_new_user`,
`hold_duplicate_direct_post`, `rls_auto_enable` (trigger-only), `confirm_subscription`, `unsubscribe` (unused). New functions are private by
default: a migration must grant EXECUTE on purpose.

## Accounts (FIX_QUEUE 34, migration 0018)
- **Profile:** own row only (RLS). The database validates every field: LinkedIn link must be `https://linkedin.com/...` or `https://www.linkedin.com/...`, no spaces, 300 characters; name 120; title 100; country 60; intent one of three; the default resume path must be `<your id>/resume.pdf`.
- **Role:** the `role` column cannot be changed through the API by anyone, admins included (trigger `guard_profile_update`); since 0025 the only app path is the `admin_set_admin` function (never yourself, never the last admin). The first admin is made in the SQL editor or with the service role, where `auth.uid()` is null.
- **Default resume:** private `profile-resumes` bucket, PDF only, 5 MB, one folder per user. Storage policies allow a user to read, write, replace and delete only `<their id>/resume.pdf`. Applying with it reads the file with the user's own session from their own folder (never a path from the request) and copies it into the private `resumes` bucket for the employer.
- **Export:** a server action. Reads with the user's own session, each query also filtered to their id, and the result is filtered once more before it is returned. Applications to roles the user posted are not included.
- **Delete:** a server action that acts only on the session's own user. Needs the typed phrase and a rate limit (3 a day), refuses admin accounts, then: remove files, write the audit row, close the roles they posted, delete the auth user (cascades remove the profile, saved jobs, saved searches). If deleting the user fails the audit row is taken back. Removing files twice is harmless, so a retry after any failure is safe.
- **What stays:** applications already sent (employers keep them until the 180-day purge; detached from the account), apply clicks (detached), companies the user created (detached) and roles they posted (closed, detached). Foreign keys are `ON DELETE SET NULL` for these (0018). `admin_actions.admin_id` stays restrictive.
- **Audit table:** `account_audit` holds a random id, the date and counts. No name, no email. Admin read only; written by the server with the service role.
- **Country (migration 0019):** `profiles.country` must be one of the 41 countries on the feed's list (database CHECK `profiles_country_known`, and zod in the action, which also fixes the spelling). 0019 first rewrote existing values that matched a name (any case) to the canonical spelling and set the rest to NULL. `lib/countries.test.ts` fails if the CHECK list and `lib/countries.ts` drift.


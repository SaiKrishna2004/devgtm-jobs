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

## 11. Operations
- The daily job fails loudly (GitHub emails the owner) if more than 30% of boards fail or a run finds 0 live jobs.
- Supabase Security Advisor run before launch, all warnings fixed or explained.
- Errors shown to users are generic; details go to server logs only.

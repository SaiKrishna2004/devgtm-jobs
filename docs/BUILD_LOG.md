# Build log

One line per step: what was built, one decision and why. This becomes the "How you built it" story.

- Planning: spec, schema with RLS (tested on local Postgres), sourcing rules, 50-company curated seed list,
  Claude Code setup (CLAUDE.md, /phase, /verify-sources, /ingest, /ship-check, security-reviewer, design-critic).
  Decision: source only from each company's own ATS API, so accuracy is built in, not bolted on.
- Added suppression rules (0002): one application per person per job, alerts never repeat a job, unsubscribes are permanent, duplicate jobs collapse to one card, companies can opt out. All tested on local Postgres.
- Added niche features (0003): territory, founding-role flag, fact chips (years, visa), GitHub stars, job reports. Ideas borrowed from Flowremote, Levels.fyi, Wellfound, RemoteOK, Teal, HiringCafe and Jobright, adapted to GTM at dev-tools.
- Final plan locked: trimmed to the brief + usability (URL filters, alerts = saved search, in-browser resume match). Fixed a gap found while reviewing: employers at already-listed companies could not post; now domain-verified employers can, and company identity fields are guarded. All RLS and suppression tests pass. Hiring signals, comp index and paid listings moved to the '2 more weeks' answer.
- Security hardening (0004): anon key made read-only, public writes via Server Actions with Turnstile + zod + Postgres rate limits, admin audit log, data retention, length/https checks, logos only from domains, CI with audit and secret checks. 11 attacks refused in tests, 0 failures.
- Phase 1: scaffolded Next.js + Supabase starter at the repo root, removed the starter demo/password pages, added zod, sanitize-html, date-fns, tsx, server-only, Geist, Vercel Analytics, security headers + CSP, and a "Coming soon" home. Decision: kept the starter's `@supabase/ssr` helpers but renamed its key to `NEXT_PUBLIC_SUPABASE_ANON_KEY` to match SETUP.md, and made the auth confirm route reject non-relative `next` redirects and hide error details. Deployed to Vercel at https://devgtm-jobs.vercel.app; live headers checked: CSP, HSTS (2y, preload), nosniff, frame-ancestors none, referrer-policy and permissions-policy all present.

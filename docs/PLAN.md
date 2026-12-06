# Final build plan (24 hours, Pro plan)

The thinking is done: spec, tested schema, sourcing rules, company list, Claude Code setup. Claude Code builds
against this fixed plan, one phase per fresh session. Nothing gets added that isn't in docs/SPEC.md.

## Pro plan rules (protect the usage limit)
- One phase per session: `/clear`, then `/phase <n>`. It reads only what that phase needs.
- Build on Sonnet (`/model sonnet`). Use Opus only to unstick one hard bug.
- Usage resets in 5-hour windows: about 3 phases per window. If a phase runs long: `/compact` once, finish, commit.
- Point Claude at files instead of pasting logs. `.claude/settings.json` blocks node_modules, .next and .env reads.

## Schedule
| # | Phase | Who | Time | Window |
|---|---|---|---|---|
| 0 | [ ] Accounts and keys (SETUP.md) | Sai | 30 min | |
| 1 | [x] Scaffold, deploy a blank page to Vercel | Claude Code | 1 h | 1 |
| 2 | [x] Run migrations, types, verify the 50 companies | Sai + Claude Code | 45 min | 1 |
| 3 | [x] Ingest + classifier + fact extraction + tests, GitHub Action, first real run | Claude Code | 2.5 h | 1-2 |
| 4 | [x] Browse, filters, job page, company block, Reo banner, design pass (design pass done by Sai's manual review at 375 and 1280 px, light and dark) | Claude Code | 3 h | 2 |
| 5 | [x] Auth, employer posting + dashboard, in-app apply | Claude Code | 2 h | 3 |
| 6 | [ ] Saved jobs + tracker, alerts (saved search + digest), resume quick match | Claude Code | 2 h | 3 |
| 7 | [ ] Admin + audit log, sitemap, /about, /privacy, Security Advisor, `/ship-check`, README, deploy | Claude Code | 2 h | 4 |
About 13.5 hours of build inside 24, with slack for usage-limit waits. If time runs short, cut in this order:
resume quick match -> alert digest email (keep the signup) -> admin reports page. Never cut: real ingest,
accuracy layers, posting + apply, Reo banner, design quality.

## Phase prompts (what `/phase <n>` follows)
**1 Scaffold.** The folder already has files, so: `npx create-next-app@latest _app -e with-supabase`, move its contents
to the root without overwriting README.md, CLAUDE.md, .gitignore (merge it), delete `_app/`. Add shadcn/ui, Geist,
zod, sanitize-html, date-fns, tsx. Security headers + CSP in `next.config` (docs/SECURITY.md §8). Add `.github/workflows/ci.yml` (already written) and confirm it passes. Home page: "Coming soon"
with the Reo logo. Push to GitHub, import in Vercel, add the two public env vars, confirm the live URL. Commit.

**2 Data.** Sai runs the four migrations in order in the Supabase SQL editor. Generate `lib/database.types.ts`.
Write `scripts/verify-sources.ts` (docs/SOURCING.md, layer 1, also fetch GitHub stars). Run it, read
`data/verify-report.md` together, drop failures, upsert verified companies (devtool_verified = true).

**3 Ingest.** `lib/classify.ts` (role family + seniority) and `lib/facts.ts` (region, founding, years, visa) with tests
on 30+ real titles/snippets. `lib/ats/{ashby,greenhouse,lever}.ts`: log one live response per ATS first, then map fields.
`scripts/ingest.ts`: layers 2-4 + never-twice rules (docs/SOURCING.md). Run locally, check counts, spot-check 5 jobs.
Health rule: exit with an error if >30% of boards fail or 0 live jobs. Call `purge_old_data()` at the end. Add GitHub secrets, trigger the workflow once, confirm `ingest_runs` has a row.

**4 Browse.** SPEC §3 seeker steps 1 and 3, §5 design. Server Components with the anon key. Filters in URL params.
Job page with JSON-LD. Reo banner with UTMs. Light/dark, mobile sheet, skeletons, empty states.
Then `design-critic` on `/` and a job page at 1280 and 390 px, fix its top 5.

**5 Post + apply.** First `lib/supabase/admin.ts` (server-only), `lib/turnstile.ts` (server verify), `lib/rate-limit.ts` (salted IP hash -> `check_rate_limit`). Every public form uses all three. Magic link login (Turnstile on the form). `/post` (domain-match flow, create-company flow, job form, preview).
Employer `/dashboard` (jobs, edit, close, applicants, signed resume links). In-app apply with PDF upload
to `resumes/<job_id>/<uuid>.pdf` via the server (check `%PDF` signature + 5 MB). Resume links: signed, 10 minutes, download. ATS apply: log click via server action (no `.select()`), open apply_url, "Did you apply?" on return.

**6 Seeker extras.** Save + tracker on `/dashboard`. "Alert me for this search" -> `subscribers.filters`, confirm email
via Brevo (if no key: store and show "You're on the list"). Digest step at the end of `scripts/ingest.ts` (never-twice
rules). Resume quick match component (pdfjs-dist, in-browser, rules in `lib/resume-match.ts` with tests).

**7 Ship.** `/admin` (pending, reports, runs, opt-out; every action written to `admin_actions`). `/privacy`. Run Supabase Security Advisor and fix findings. `/sitemap.xml`. `/about` (how we verify jobs, in plain words).
Run `/ship-check`, fix all fails. README. Final deploy. Fill docs/BUILD_LOG.md.

# DevGTM Jobs, by Reo.Dev

The job board for GTM people (sales, solutions, DevRel, marketing, RevOps, CS, partnerships) at
developer-tool and infra companies. Built as a take-home for Reo.Dev. Review is a live call.

**Read before any work:** `docs/SPEC.md` (what to build, and what NOT to build), `docs/PLAN.md` (which phase we are in).
`docs/DECISIONS.md` explains every choice; follow it, and ask before deviating.
Read `docs/SOURCING.md` before touching ingest, `docs/SECURITY.md` before touching auth, RLS, forms or uploads.
Do not read the other docs unless the task needs them. Keep context small: we are on a Pro plan.

## Stack (fixed, free tiers only)
- Next.js (App Router, TypeScript, Server Components, Server Actions), Tailwind, shadcn/ui, Geist font
- Supabase: Postgres + Auth (magic link) + Storage. `@supabase/ssr` for server/client helpers
- Vercel Hobby for the frontend. GitHub Actions for the daily cron (`.github/workflows/daily-ingest.yml`)
- Ingest: TypeScript run with `tsx`. Public ATS JSON APIs only (Ashby, Greenhouse, Lever). No paid APIs.

## Hard rules
1. **Schema is the source of truth**: `supabase/migrations/`. Never change tables from the dashboard.
   New change = new numbered migration file. RLS stays ON for every table.
2. **The anon key is read-only.** Anonymous writes (apply, subscribe, report, apply-click) go only through Server
   Actions that verify Turnstile, validate with zod, call `check_rate_limit` with a salted IP hash, then write with
   `lib/supabase/admin.ts` (imports 'server-only', the ONLY web module allowed to read `SUPABASE_SERVICE_ROLE_KEY`).
   Signed-in writes use the user's session under RLS. Never prefix a secret with `NEXT_PUBLIC_`.
3. **Only real, live postings from genuine dev-tool companies.** Jobs come only from companies in
   `data/companies.verified.json` (output of `/verify-sources`), from the company's own ATS, and pass
   the GTM title classifier. Never invent, sample or seed fake jobs, even for testing the UI. Use real ingest data.
4. **Sanitize all job HTML** on ingest (`sanitize-html` allowlist) and validate every form with `zod` on the server.
5. **No secrets in git.** `.env*` is gitignored. Ask the user to paste keys into `.env.local` themselves.
6. Security is a feature: follow docs/SECURITY.md exactly. Any new table gets RLS + a test in `supabase/tests/`.
   Never render unsanitized HTML, never fetch a user-supplied URL on the server, never expose error details to users.
7. Small, working increments. After each phase: `npm run build` passes, then commit with a clear message.
8. Install only what docs/SPEC.md §2 lists. Build only what SPEC lists; if something seems missing, ask.

## Commands
- `npm run dev` · `npm run build` · `npm run lint`
- `npm run verify-sources` -> checks every seed company, writes `data/companies.verified.json` + report
- `npm run ingest` -> one ingest run against Supabase (needs `.env.local`)
- Slash commands: `/phase <n>` (1-7) start a build phase · `/verify-sources` · `/ingest` · `/ship-check` (pre-demo audit)
- Subagents: `security-reviewer` (RLS, secrets, forms), `design-critic` (screenshots against docs/SPEC.md design rules)

## Product language
- The product is "DevGTM Jobs". Tagline: "GTM jobs at dev-tool and infra companies. Verified live, daily."
- Reo banner copy (from the brief): "Landed your next role at a top tech company? Try Reo free to sell better."
  Link to https://www.reo.dev/?utm_source=devgtm_jobs&utm_medium=banner&utm_campaign=<header|inline|tracker>.
- Role families (DB values): sales, solutions, devrel, marketing, revops, customer_success, partnerships.
  Labels: Sales, Solutions & SE, DevRel & Community, Marketing & Growth, RevOps & GTM Eng, Customer Success, Partnerships.

## Working style for this repo
- Plan first for anything over ~50 lines; show the plan, then build.
- Prefer editing existing files over creating new ones. No placeholder lorem ipsum in shipped UI.
- When done with a phase, update the checkbox in `docs/PLAN.md` and write one line in `docs/BUILD_LOG.md`
  (what was built, any decision made and why). This log feeds the "How you built it" part of the review.

## Journal rule (always)
After every task, before committing: add an entry to docs/BUILD_JOURNAL.md (What happened, Why, Fix, Lesson) and a line in its Prompt log. Tick the item in docs/FIX_QUEUE.md. Never start a task that is not in FIX_QUEUE.md.

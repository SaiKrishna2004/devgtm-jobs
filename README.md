# DevGTM Jobs, by Reo.Dev

A job board for sales, solutions, DevRel, marketing, RevOps, customer success and partnerships roles at developer-tool and infra companies. Every job comes from the company's own careers page and is re-checked daily.

**Live: https://devgtm-jobs.vercel.app**

![The feed](docs/screenshots/feed.png)

Right now: 110 verified companies (99 with a live role today) and 2,636 live postings, 1,149 of them with a salary. The board shows 2,269 roles. The gap of 367 is checked: postings that are the same role listed in several places (same company, title and workplace), plus a few near-duplicates (same company, title and city, different workplace). How it holds up as it grows: [docs/SCALING.md](docs/SCALING.md).

---

## 1. The brief, and what is built

| The brief asked for | What is built |
|---|---|
| Claude Code, GitHub, Vercel, Supabase, free tiers | All of them, free tiers only. See [Stack](#4-stack-and-how-it-was-built). |
| Daily cron that finds new dev-tool GTM jobs | GitHub Actions runs `scripts/ingest.ts` twice a day, at 03:17 and 15:17 UTC. A "Run workflow" button runs it on demand. |
| Title, company, logo, location, salary, description, apply link | All seven on every job. No salary posted means "Not disclosed". We never guess. |
| Only real, live postings from genuine dev-tool companies, and how it is checked | Five accuracy layers. See [section 2](#2-how-jobs-are-sourced-and-kept-accurate). |
| Simple frontend with design taste | URL-driven filters (country, role, level, pay, workplace and more), sort bar, mobile layout, light and dark theme. |
| Companies sign up and post a job | Magic-link sign-in. A company email address publishes instantly. Any other email goes to a review queue. Admin console to approve or reject. |
| Job seekers browse and apply | Browse, search and filter with no account. Apply on the company's own form. Direct posts have an in-app form with a PDF resume. |
| Reo logo and placeholder banner | Reo mark in the header, the brief's banner copy in the header and inline in the feed, and a link on the About page. All links carry UTM tags. |
| Nice to have: email capture and new-job alerts | **Replaced by saved searches** (no email): save a search, see "N new since you last looked". Email alerts are designed in [docs/ROADMAP.md](docs/ROADMAP.md), not built. |
| Nice to have: saved jobs and tracking | Save a job, or track one you applied to elsewhere, and move it through stages under My jobs (tabs: Applied here, Tracking, Saved, Searches). |

### Accounts

- **Sign up.** There is no separate sign-up. Sign in with your email and a one-time link; the same link creates your account the first time. No password.
- **Welcome.** On your first sign-in you land on `/welcome`. It asks for your name (required) and, if you like, why you are here (find a job, hire or both), your current title, country (picked from the same list as the feed's country filter) and LinkedIn link. If you say you hire, it shows the company it found for your email domain, or says that a personal email means your posts go to review. You are asked once.
- **The menu.** Every signed-in page has an avatar menu in the header (your first name and a chevron, so it reads as a menu) with your name and email, My jobs, Saved searches, Dashboard (if you hire), Account, Admin (admins only) and Sign out. It is the same on phones and desktops.
- **Account page** (`/account`). Edit your profile. Keep a default resume (a private PDF, up to 5 MB) that prefills the Apply form, name and email included. Sign out, or sign out of all devices. An account with no name gets a one-line, dismissible nudge to add one.
- **Download my data.** One click gives you a JSON file with your profile, the applications you sent here, saved jobs, saved searches and roles you posted. Only your own rows. Nobody else's data is in it, including applicants to roles you posted.
- **Delete my account.** You type "delete my account" to confirm. One server action, using only your own session, then removes your default resume, writes an audit row (a random id and counts, no name or email), closes the roles you posted, and deletes your user. The database removes your profile, saved jobs and saved searches with it. Applications you already sent stay with the employer until the 180-day purge. Admin accounts cannot be deleted this way.

Not built on purpose (reasons in [docs/SPEC.md](docs/SPEC.md) section 6): AI scoring, scraping aggregators, passwords, paid listings, talent profiles. Resume quick match is on the roadmap.

## 2. How jobs are sourced and kept accurate

Full detail: [docs/SOURCING.md](docs/SOURCING.md). The short version is five layers.

1. **Is it a genuine dev-tool company?** A curated list, verified by `npm run verify-sources`. A company is admitted only with a live board on Ashby, Greenhouse, Lever or Recruitee that belongs to it, plus a developer signal (a GitHub org or a docs site). The check rejected three boards that looked right but belonged to other companies.
2. **Is the job real and live?** Jobs come only from the company's own board. The apply link must be on that ATS or the company's own domain. Every run stamps when each job was last seen. A job that disappears from a successful fetch is closed. A failed fetch closes nothing.
3. **Is it a GTM role?** A deterministic title classifier, no AI, covered by unit tests on real titles. Last run: 5,822 postings fetched, 3,186 rejected (3,181 as not GTM, 5 by the apply-link check), 2,636 kept.
4. **No lying by omission.** Pay, location and seniority are extracted from the posting, never invented. Unsure means blank.
5. **People check too.** "Report this job" goes to the admin queue.

**The pay gate (Base vs OTE).** One function, `lib/pay.ts`, judges every salary figure. The rule is: if we are not sure, show nothing.
- A figure marked OTE or total compensation is shown with an OTE tag. A figure marked base gets a base tag.
- A figure next to commission or bonus with no label is of unknown basis. It is dropped.
- Amounts that are impossible for the period, and ranges wider than 3x, are dropped. We do not "fix" them.
- Native currency is shown exactly. Only the small "≈ $174k" conversion is approximate, from daily FX rates.
- Today: 278 jobs show base pay, 340 show OTE, 531 show a figure with no label.

**The audit report.** `npm run audit:data` reads the live data and lists what looks wrong: salary outliers (94 flagged against the middle 90%, none of them impossible: single odd figures like "$50,003" are now hidden at ingest), jobs with no usable location (19, down from 39 after a bare "Remote" started taking the place its title names), and low-confidence titles (233). Country is known for 2,559 of 2,636 jobs. Most of the data fixes started from this report.

**Schedule and watchdog.** The ingest runs twice a day, at 03:17 and 15:17 UTC. It fails the run (and GitHub emails the owner) if more than 30% of boards fail or it finds no jobs at all. A second daily check on Vercel (05:47 UTC) looks at when the last run finished. If it is older than 14 hours, it starts the GitHub workflow itself. The site shows "last refreshed" from the database.

## 3. Security

Full design: [docs/SECURITY.md](docs/SECURITY.md).

- **Row Level Security is on for every table.** The public key can only read. Anonymous writes go through Server Actions that validate with zod, check a rate limit on a salted hash of the IP, and only then write with a server-only service key. Applying, reporting a job, posting and signing in also verify Cloudflare Turnstile. Apply clicks are rate limited only. That key is never in client code, and CI fails the build if it appears there.
- **The database enforces the rules, not the UI.** Triggers cap and review direct posts, hold duplicates, guard status changes and stop forged fields. Applicant stages move only through one checked function. Saved searches are limited to 20 per user.
- **Function grants.** Postgres lets everyone run a function by default. Trigger-only functions are private, unused API functions are closed, and new functions are private until a migration grants them. The Supabase Security Advisor's remaining 20 warnings are each explained in [docs/SECURITY.md](docs/SECURITY.md).
- **Accounts.** Your profile is readable and editable only by you. The database checks every field (name, LinkedIn link, lengths) and a trigger stops anyone changing their own role through the API. The default resume is in a private bucket, one folder per user. Export and delete act only on the signed-in user's own session; there is no user id in the request to forge. Delete asks for a typed confirmation and is rate limited.
- **HTML and links.** All job HTML is sanitized with an allowlist at ingest. The server never fetches a user-supplied URL. Errors shown to users are generic.
- **Tests.** 19 SQL test files (225 checks) run on every push in CI, on an in-memory Postgres, with no credentials: `npm run test:sql`. Beside them: 288 unit tests and about 125 Playwright tests (the ones that write to the real database, such as the full account flow, run only with `npm run test:e2e:write`).
- **We tested the tests.** An early SQL test passed because a blocked UPDATE that matches zero rows raises no error. Now every such check also asserts the data is unchanged afterwards. To prove the tests can fail, we temporarily opened a hole (a grant plus a permissive policy, a dropped revoke) and watched them go red. The runner fails on any "(bad)" line, in notices and in result rows. This found two real problems: a test fixture that granted every function to every role, and a runner that never printed result rows. Both are written up in [docs/BUILD_JOURNAL.md](docs/BUILD_JOURNAL.md).

## 4. Stack and how it was built

Next.js (App Router, TypeScript, Server Components and Actions), Tailwind, shadcn/ui, Geist, Supabase (Postgres, magic-link Auth, Storage), Vercel Hobby, GitHub Actions. Jobs come from public ATS JSON APIs only. No paid services. Why each choice, and what was rejected: [docs/DECISIONS.md](docs/DECISIONS.md).

**Built with Claude Code.** Every phase, bug, decision and prompt is in [docs/BUILD_JOURNAL.md](docs/BUILD_JOURNAL.md). The rules Claude worked under (stack, hard rules, security, "never invent jobs") are in [CLAUDE.md](CLAUDE.md), with slash commands and reviewer subagents in `.claude/`. Most changes were reviewed by a security subagent and a design subagent before commit.

## 5. Run it locally

You need Node 22 and a Supabase project.

```bash
npm install
cp .env.example .env.local      # then fill in the values below
npm run dev                     # http://localhost:3000
```

Environment variables (names only, never commit values):

| Name | Used for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and server reads |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only writes and ingest |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Bot check on forms |
| `RATE_LIMIT_SALT` | Salt for the hashed IP in rate limits |
| `NEXT_PUBLIC_SITE_URL` | Links, sitemap, share images |
| `SITE_URL`, `REVALIDATE_SECRET` | Ingest tells the site to refresh its cache |
| `CRON_SECRET`, `GITHUB_DISPATCH_TOKEN` | The watchdog that restarts a late ingest |
| `GITHUB_TOKEN` (optional) | Higher GitHub API limits for `verify-sources` |

| Command | Does |
|---|---|
| `npm run verify-sources` | Checks every seed company, writes `data/companies.verified.json` |
| `npm run ingest` | One ingest run against your Supabase |
| `npm run audit:data` | The data audit report |
| `npm test` | Unit tests |
| `npm run test:sql` | All SQL tests, no database needed |
| `npm run test:e2e` | Playwright against a local dev server (write tests skipped) |
| `npm run build` | Production build |

**Migration workflow.** The schema lives in `supabase/migrations/`, and only there. Never change a table in the dashboard. A change is a new numbered file (now at 0025). Write it, run `npm run test:sql`, apply it with `npx supabase db push --linked`, then deploy the app. Row Level Security stays on for every table, and every new table gets a test in `supabase/tests/`.

## 6. With two more weeks

The plan, with the design and the order, is in [docs/ROADMAP.md](docs/ROADMAP.md). The top items:

1. **Email alerts** on top of saved searches: double opt-in, daily or weekly digest, one-click unsubscribe, never the same job twice (the tables already exist).
2. **More sources:** Workday and custom careers pages, and a weekly list of dev-tool companies we do not track yet.
3. **Resume quick match** in the browser, with no upload.
4. **A hiring-signals and GTM pay index** from data we already collect. That is the media asset for Reo.

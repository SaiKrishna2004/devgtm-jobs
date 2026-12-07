# Final product spec: DevGTM Jobs (Part 1)

Rule for this spec: build what Reo's brief asks for, done very well, plus only the small things that make
it easier to use. Bigger ideas are not built; they are the answer to "what would you add in 2 more weeks".

## 1. The brief, mapped to what we build
| Reo asked for | What we build | Where |
|---|---|---|
| Claude Code, GitHub, Vercel, Supabase, free tiers | Next.js on Vercel Hobby, Supabase free, GitHub public repo, GitHub Actions | Stack below |
| Daily cron that scrapes new dev-tool GTM jobs | GitHub Actions runs `scripts/ingest.ts` every day; manual "Run workflow" button for the demo | docs/SOURCING.md |
| Title, company, logo, location, salary, description, apply link | All seven on every job. Salary shows "Not disclosed" when the company didn't post it (we never guess) | §4 |
| Only real, live postings from genuine dev-tool companies, and how we check | 5 accuracy layers: curated + verified companies, company's own ATS only, GTM classifier, daily liveness, "Report this job" | docs/SOURCING.md |
| Simple, usable frontend with design taste | Calm editorial UI, URL-driven filters, fast, mobile, dark mode | §5 |
| Companies sign up and post a job | Magic-link sign-in, company email = instant publish, other emails = review queue | §3 Employer |
| Job seekers browse and apply | Browse/search/filter without an account. Apply on the company's own form, or in-app for direct posts | §3 Seeker |
| Reo logo + placeholder banner | Reo logo in header ("by Reo.Dev"), banner with the brief's copy, UTM-tagged | §5 |
| Nice: email capture + new-job alerts | "Alert me for this search": saves the current filters, double opt-in, daily digest | §3 |
| Nice: saved jobs + job tracking | Save, then move through Saved, Applied, Interviewing, Offer, Rejected | §3 |

## 2. Stack (and nothing else)
Next.js (App Router, TypeScript, Server Components, Server Actions) · Tailwind · shadcn/ui · Geist ·
Supabase (Postgres, Auth magic link, Storage) via `@supabase/ssr` · zod · sanitize-html · date-fns ·
pdfjs-dist (resume match, in the browser) · tsx (scripts) · server-only · Cloudflare Turnstile (free bot check) · Vercel Analytics (free) · Brevo HTTP API for alert emails (free). Security design: docs/SECURITY.md.

## 3. Users and flows
**Seeker (no account needed to browse or apply)**
1. Browse `/`: newest first (see the concentration rule below). Search box + filters, all stored in the URL (shareable, back button works):
   role family, territory (North America, EMEA, APAC, LATAM, global), workplace (remote, hybrid, onsite),
   founding roles only, salary disclosed only, company category. Counts next to each option.
   **Visa sponsorship is never a filter.** Only ~1% of postings state it (11 yes / 4 no of 1,400), so a filter would hide
   almost everything and imply "no" for jobs that simply do not say. It shows only as a fact chip on a card and job page
   when the posting states it ("Visa sponsorship" / "No visa sponsorship"); silent postings show nothing.
   **Concentration rule (one company must not own the feed).** Live data: Cloudflare 266 and Datadog 183 of 1,261 cards
   (35%); the top 5 companies are 53%. A card is one `dedupe_key`, so the same role in many cities is already one card
   (Cloudflare 292 raw jobs -> 266 cards, Datadog 252 -> 183).
   - Applies to the default feed and the role-family views. A page is 20 cards; per page, at most **2 cards per company**.
     The rest of that company's matching cards collapse into one row, "+N more roles at Cloudflare", which opens the
     company's filtered list (`/?company=cloudflare`, keeping the active role family).
   - When a **company filter or a search query** is active, show everything, no cap and no collapse row.
   - Sort: `posted_at` descending (ATS publish date; `first_seen_at` only when it is null), shown as "Posted 3d ago"; "New" dot only when posted_at is < 48h; ties (a whole board first seen in one run shares a timestamp) are broken by
     company diversity, round-robin across companies, then by `posted_at`. Reopened roles keep their original
     `first_seen_at`, so they never jump to the top as "new".
2. **Quick match from your resume** (the HiringCafe-style shortcut, done privately): drop a PDF, it is read
   **in the browser** (pdfjs-dist), never uploaded. Simple rules map it to filters: most recent job titles ->
   role family, total years from date ranges -> seniority, location -> territory, plus up to 5 keywords
   (tools like Salesforce, HubSpot, Clay) for search. The filters are applied and shown as editable chips:
   "We set: Sales, EMEA, 3-5 yrs. Change anything." No score, no AI, nothing stored. If it can't read the PDF, it says so.
3. Job page `/jobs/[id]-[slug]`: the seven fields, fact chips (founding, years required, visa sponsorship when
   stated), company block (logo, one-liner, category, GitHub stars, docs link), "Verified live · checked 6h ago ·
   from <company>'s careers page", Apply, Save, Report this job. `JobPosting` JSON-LD for Google for Jobs.
   Same role in several cities = one page listing all locations.
4. Apply: ATS jobs open the company's own form in a new tab (click logged). On return: "Did you apply?" ->
   moves it to Applied. Direct posts: in-app form (name, email, LinkedIn, PDF resume), one application per email per job.
5. Signed in (magic link): Save jobs, tracker at `/dashboard` (stage select + private notes). "Applied 3 Dec" shows on cards.
6. Alerts: "Alert me for this search" on the browse page saves the current filters with an email. Confirm by email,
   then one daily digest only when there are new matches. Never the same job twice. One-click unsubscribe, permanent.

**Employer**
1. `/post` -> sign in with magic link. If their email domain matches a company we already list (e.g. jane@supabase.com),
   they post for it straight away and can edit its one-liner ("Verified employer"). Logos always come from the company domain.
2. Otherwise they create the company (name, domain, website). Their post waits in the review queue.
3. Job form (zod-validated): title, role family, location, workplace, salary range + currency (optional), description
   (plain text with basic formatting, sanitized). Preview before publish.
4. `/dashboard`: their jobs (live, pending, closed), edit, close, view applicants, open resumes via short-lived links.
5. Limits: 10 posts a day per account; a post that duplicates their own live ATS job is held for review.

**Admin (Sai)** `/admin`: pending jobs (approve/reject), job reports, ingest run history, company opt-outs.

**Company that wants out:** footer of each company block: "Is this your company? Ask to be removed." Admin sets opted_out; jobs vanish.

## 4. Data
Migrations: `0001_init.sql` (core + RLS), `0002_suppression.sql` (never-twice rules), `0003_niche_features.sql`
(fact columns, GitHub stars, job reports), `0004_security.sql` (read-only anon key, rate limits, admin audit log, retention, length checks). All tested on Postgres: `supabase/tests/`.
Salary: stored only from the ATS's structured field or a clear range in the description; else null.
Logo: `companies.logo_url`, else Google favicon service for the domain (128px), else a monogram.

## 5. Design rules (judged on the call)
- Calm, editorial, technical: Linear changelog meets Vercel docs. Not a template.
- Geist Sans + Geist Mono (mono for salary, dates, counts). Zinc neutrals + one accent from Reo's logo. Light and dark.
- Header: DevGTM Jobs wordmark, "by Reo.Dev" with Reo logo (one link, 44 px target), Post a job, then "Sign in" when signed out and "Dashboard" (plus "My applications", and "Admin (n)" for admins) when signed in; on phones the signed-in links collapse into one "Menu". Decided 7 Dec.
- Banner: the brief's copy, "Landed your next role at a top tech company? Try Reo free to sell better.", slim bar
  under the header plus one inline card after the 6th job. Links: `https://www.reo.dev/?utm_source=devgtm_jobs&utm_medium=banner&utm_campaign=<header|inline|tracker>`.
- Job row: 32px logo, title, company · location · workplace chip, salary right-aligned in mono, "New" dot (first seen < 48h),
  relative date, "Founding" badge. 64-72px rows, max width ~1100px.
- `/` focuses search. Filters apply instantly. Skeletons while loading, clear empty states ("No DevRel roles in APAC
  today. Get an alert when one opens."), friendly errors. Mobile: filters in a bottom sheet.
- Accessibility: keyboard reachable, visible focus, 4.5:1 contrast, labels on every input. Lighthouse 90+.
- Footer: How we verify jobs (`/about`), Privacy (`/privacy`, plain words: what we store, for how long, how to delete), Ask to remove your company.

## 6. Not building (and why), so we can answer "why not X"
| Not built | Why |
|---|---|
| AI resume scoring / AI summaries | Paid APIs break the free-tier rule; rules in the browser get 80% of the benefit with zero privacy risk |
| Scraping LinkedIn or aggregators | Inaccurate, duplicated, against their terms. Company ATS APIs are the source of truth |
| Passwords / Google sign-in | Magic links: nothing to leak, one less setup. Google OAuth is a 15-minute add later |
| Paid or featured listings | No audience yet; monetize after launch |
| Talent profiles, one-click apply | Needs moderation and privacy work; a "2 more weeks" item |
| Hiring-signals dashboard, GTM Comp Index, weekly Hiring Index | Out of the brief. The data is collected (`company_hiring_signals` view, salary fields) and it's our "2 more weeks / media asset" answer |

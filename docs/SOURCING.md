# How jobs are sourced and kept accurate

## The principle
We never scrape aggregators or LinkedIn. Every job comes from **the company's own careers page**, read
through the public JSON API of its applicant tracking system. That one choice removes most accuracy
problems: no reposts, no expired copies, no fake listings, and the Apply button goes to the real form.

## The loop (runs daily at 03:17 UTC via GitHub Actions, also runnable by hand)
```
data/companies.seed.json  --(npm run verify-sources)-->  data/companies.verified.json
                                                              |
                         GitHub Actions cron  ->  scripts/ingest.ts
                                                              |
  for each verified company:  fetch its ATS board  ->  keep GTM roles  ->  normalize  ->  upsert to Supabase
  then: close jobs that vanished from a board we fetched successfully, log the run to ingest_runs
```

## Five layers of accuracy (this is the answer to "how do you check this")
**Layer 1: Is this a genuine dev-tool or infra company?** (`scripts/verify-sources.ts`, run on demand)
A company is admitted only if it is on the curated list AND has a **live ATS board (mandatory, because that is
where jobs come from) PLUS at least one dev-tool signal** (GitHub org or docs site). Checks:
- GitHub org exists (`api.github.com/orgs/<org>`), record public repos and followers
- Docs site responds 200 (`docs_url`), a strong sign the product is built for developers
- ATS board is live (mandatory): the slug returns jobs on Ashby, Greenhouse or Lever (auto-detected)
Output: `data/companies.verified.json` plus `data/verify-report.md` (pass/fail per check, kept in git as proof).

**Layer 2: Is the job real and live?**
- It is listed on the company's own board today (the API only returns listed jobs).
- `apply_url` must be on the ATS domain (`jobs.ashbyhq.com`, `boards.greenhouse.io`, `job-boards.greenhouse.io`,
  `jobs.lever.co`) or the company's own domain. Anything else is dropped.
- Every run stamps `last_seen_at` / `last_verified_at`. The UI shows "checked X hours ago".

**Layer 3: Is it a GTM role?** Deterministic title classifier (`lib/classify.ts`), auditable and free:
| family | include (case-insensitive) |
|---|---|
| devrel | developer advocate, developer relations, devrel, evangelist, community (manager, lead) |
| solutions | solutions engineer/architect/consultant, sales engineer, pre-sales, forward deployed |
| sales | account executive, \bAE\b, SDR, BDR, sales development, business development, account manager, sales |
| marketing | marketing, product marketing, growth, content, brand, demand gen, SEO, lifecycle, events, communications |
| revops | revenue operations, sales operations, revops, GTM engineer, go-to-market engineer, marketing operations, deal desk |
| customer_success | customer success, technical account manager, onboarding, implementation |
| partnerships | partnership, partner, alliances, channel |
Exclude if the title matches: software/backend/frontend/ML/data/security/platform/site reliability engineer
(unless it also matches solutions/sales/GTM/customer engineer), recruiter, legal, counsel, finance,
accountant, designer, people, HR, IT, support engineer. Seniority from title: intern/junior/associate -> entry,
senior/sr -> senior, lead/principal/staff/manager -> lead, head/director/VP/chief -> exec, else mid.
Unit-test the classifier with ~30 real titles (`lib/classify.test.ts`).

**Layer 4: Do not lie by omission.**
- A board fetch that fails (network, 429, 5xx) closes nothing. Only a successful fetch can close jobs.
- A job missing from a successful fetch: `status = 'closed'`, `closed_at = now()`. It drops off the site.
- Every run writes `ingest_runs` (companies checked, seen, new, closed, errors). Shown in `/admin/runs`.

**Layer 5: People check too.** "Report this job" (closed, not GTM, not dev-tool, wrong info, spam) lands in `/admin`.

## Fact extraction at ingest (regex on title + description, unit-tested, no AI cost)
- `region`: from location text and description (US/Canada/"North America" -> north_america; UK/EU/Europe/EMEA -> emea;
  India/APAC/Singapore/Australia/Japan -> apac; Brazil/Mexico/LATAM -> latam; "anywhere"/"worldwide" -> global).
- `is_founding`: title or first paragraph has "founding", "first (sales|marketing|GTM|DevRel) hire", "employee #".
- `years_min`: first "N+ years" / "N-M years" in the requirements; null if none.
- `visa_sponsorship`: "visa sponsorship (is )?(available|provided)" -> true,
  "(not|unable to) (offer|provide) visa sponsorship" -> false, else null.
- Company `github_stars`: stars of its top public repo, from the GitHub API during verify-sources. Shown only when found.

## Never twice (dedupe and suppression rules, enforced in the database: `0002_suppression.sql`)
- **Same job, many copies:** one row per `dedupe_key` (company + normalized title + workplace). The list shows
  one card and "+3 locations" under it. A role that closes and reopens within 30 days keeps its original
  `first_seen_at`, so it is never falsely flagged "new" (ingest copies it from the closed row with the same key).
- **Direct post that copies a live ATS job** from the same company: held as `pending` for review.
- **Companies that opt out:** `companies.opted_out = true`. Ingest skips them and their jobs vanish at once.
  Footer link on every company page: "Is this your company? Claim the page or ask to be removed."

## ATS endpoints (public, no key)
| ATS | List endpoint | Fields we use |
|---|---|---|
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/<slug>?includeCompensation=true` | `jobs[]`: id, title, location, isRemote / workplaceType, publishedAt, descriptionHtml, jobUrl, applyUrl, compensation.summaryComponents / compensationTierSummary |
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/<slug>/jobs?content=true` | id, title, location.name, updated_at / first_published, content (HTML-escaped: unescape then sanitize), absolute_url. Salary: `GET .../jobs/<id>?pay_transparency=true` -> pay_input_ranges (only for GTM matches) |
| Lever | `https://api.lever.co/v0/postings/<slug>?mode=json` | id, text, categories.location, workplaceType, createdAt, descriptionHtml + lists, hostedUrl, applyUrl, salaryRange |
Verify field names against one live response before writing the parser (log one sample per ATS).

Salary: use the structured field when present; else regex the description for a currency range;
else null and show "Not disclosed". Store min/max as integers in the stated currency and period.
Be polite: one request per board, 300ms between companies, `User-Agent: DevGTM-Jobs (contact: <your email>)`.

## Why GitHub Actions for the cron (not Vercel Cron)
Vercel Hobby crons are limited and serverless functions time out quickly. GitHub Actions gives free
minutes, full logs for every run, a manual "Run workflow" button for the live demo, and keeps the
service role key out of the web app entirely. Note: GitHub pauses scheduled workflows after 60 days
without repo activity; the workflow's own commits of `data/last-run.json` keep it active.

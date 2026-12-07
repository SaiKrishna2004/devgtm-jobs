# Scaling DevGTM Jobs

What was measured, what was changed, what it does now, and where each layer breaks as the board grows from 45 companies to 100, 500 and 5,000.

Every number is labelled. **Measured (prod)** was taken against the live site or the live database. **Measured (in-memory Postgres)** was taken with the real 1,401 live jobs loaded into an in-memory Postgres (PGlite, `npm run feed:profile`): good for comparing before and after and 1x against 10x, not a latency promise for Supabase. **Projected** is arithmetic from a measured number, with the assumption written next to it. Nothing projected is presented as measured.

Today: 45 verified companies, 2,882 listings fetched per run, 1,401 live GTM jobs, 11.1 MB of job descriptions (average 7.9 KB each).

Reproduce: `npm run measure boards|feed|phases|http`, `npm run feed:profile -- [scale] [parts]`, `npm run feed:equiv`.

---

## 1. Before: where the time went (7 Dec, measured first, before changing anything)

| Thing | Measured (prod) |
|---|---|
| Fetching all 45 boards, one after another | 31.1 s total (17.8 s of it network). Mean 396 ms per board, median 311, p90 747, max 1,403. Ashby (34 boards) mean 289 ms, Greenhouse (10) 669 ms, Lever (1) 1,321 ms |
| A whole CI ingest run | 250 s, 256 s, 305 s |
| Greenhouse pay lookups (one extra request per job) | 836 live Greenhouse jobs, 452 with no stored salary, 395 ms per lookup: about 314 s per run if all were repeated |
| Feed object cached by the app | 1,675,160 bytes for 1,402 rows (about 1,195 bytes a row), against the platform cache limit of 2 MB: **84% full** |
| Building that object | 1.3 s |
| Feed over HTTP, 20 real URLs x 3 rounds (60 requests) | TTFB p50 302 ms, p95 684 ms. Total p50 552 ms, p95 876 ms. Mean 224 KB |

Conclusions that changed the plan:

1. **The bottleneck was not fetching boards (31 s of 250-305 s). It was the extra request per Greenhouse job for pay.** Making fetches parallel alone would have saved almost nothing.
2. **Logos were not the problem.** I first assumed they were re-fetched on every run. They were not: a logo already stored in our bucket was already skipped. That claim was wrong and is corrected here.
3. **The feed cache was one object holding every job.** At 84% of the limit, a few more companies would have silently stopped it caching.

## 2. What was changed

| Layer | Change | Migration |
|---|---|---|
| Ingest work per run | Each board gets a content hash; an unchanged board is only stamped as seen (no pay lookups, no job writes). Each job gets a hash too. Greenhouse pay is looked up only for new jobs, jobs whose content changed, and a weekly recheck, inside a budget of 400 lookups per run (150 of them rechecks). Logos only when missing or older than 7 days. | 0020 |
| Fetching | A bounded pool: 6 requests at once, at most 2 to one ATS host, 100 ms between starts to a host. Retry only timeouts and 5xx (3 tries, 0.5 s then 1.5 s plus jitter). Never retry a 4xx. | none |
| Feed | Filtering, facet counts, sorting, paging, the 2-per-company cap and card grouping run in Postgres. The app reads one page at a time and caches each query's small result for an hour. No object holds all jobs. Security invoker: row level security still decides what a caller sees. | 0021 |
| Feed speed | Stored `level`, `years_bucket` and `pay_usd` instead of computing them per row. All facet counts in one pass. Company signals once per call. Indexes for the hot filters. After every ingest the site visits the 24 top feed pages so a visitor rarely meets a cold one. | 0022 |
| Board health | `board_state` records every board's last result, duration and failure streak. The admin "Boards" tab lists boards worst first and flags 3 failed runs in a row. | 0020 |
| New sources | SmartRecruiters (Posting API) and Recruitee (Careers Site API) adapters, tested against real responses. Workable is not built yet (section 6). | 0023 |

Near-duplicate detection stays in TypeScript (the city rules are not worth a second copy in SQL). The ingest stores the result in `jobs.card_key`, and SQL groups on it.

## 3. After

### Ingest (measured, prod, 45 boards, 7 Dec)

| Run | Time | Boards processed / unchanged | Greenhouse pay lookups |
|---|---|---|---|
| Before, CI | 250-305 s | all | about 452 (every job without a stored salary) |
| First run after the migration (everything new to the hash) | 101 s | all | not logged |
| Unchanged run, minutes later | **11 s** | 1 / 44 | **1** |
| Forced full run (`FORCE_ALL=1`, every job rewritten) | 88 s | 45 / 0 | 400 (the budget; 430 more deferred to later runs) |

An ordinary day is the unchanged case plus a few changed boards. The forced run is the worst case, and it is capped at 400 lookups by design: loading a very large new board takes several runs to learn every pay figure, not one long run.

### Feed

| | Before | After |
|---|---|---|
| HTTP TTFB p50 / p95 (prod, 20 URLs, warm) | 302 / 684 ms | 287 / 405 ms |
| HTTP total p50 / p95 (prod, warm) | 552 / 876 ms | 526 / 790 ms |
| Cached object | 1,675,160 B, all jobs | about 27 KB per query (page 1: 27,297 B) |
| One cold `feed()` call (prod, 0021 only) | n/a | 0.3-1.0 s |
| `feed()` p50 / p95 / max, in-memory Postgres, 1,401 jobs | 36 / 596 / 654 ms (0021) | **22 / 45 / 46 ms** (0022) |
| `feed()` p50 / p95, in-memory Postgres, 14,010 jobs (10x) | not measured | 157 / 415 ms |

Why 0021 was slow for two URLs: yearly USD pay was computed per row, several times per call (the page query and each facet), each time reading the exchange-rate table. The pay-filter URLs took 530-630 ms against a 36 ms median. The median hid it; the slowest URL did not. Fix and proof are in BUILD_JOURNAL 7.38. The production figure for 0022 is added once 0022 is applied and re-measured.

**Same results.** `npm run feed:equiv` loads the real live rows into an in-memory Postgres and compares the old in-memory code (kept as `lib/feed-reference.ts`) with the SQL on the 20 real URLs and every page of each: 226 of 226 pages identical (card ids in order, "+N more" rows, totals, page counts, every facet count). A deliberately broken tie-break turned it red.

## 4. Projected limits per layer

Assumptions, all from the measurements above: 31 live GTM jobs and 64 listings per company; average description 7.9 KB; ingest costs 0.24 s per unchanged board (11 s for 45); a full rewrite costs about 2 s per board plus the capped pay lookups; about 0.4% of jobs are new per run (6 new of 1,401 on 7 Dec); the feed scan grows in proportion to live jobs (in-memory Postgres: 10x the jobs gave about 9x the p95).

| Layer | 45 now | 100 companies | 500 | 5,000 | What breaks, and the fix |
|---|---|---|---|---|---|
| Live jobs | 1,401 | about 3,100 | about 15,500 | about 155,000 | |
| Unchanged ingest run | 11 s | about 25 s | about 2 min | **about 20 min** | The workflow has a 15-minute limit. At 5,000, split boards across 2-4 parallel jobs by hash, or raise the limit. Fetch rate is also bounded by 2 requests per ATS host: Ashby carries most boards. |
| Daily ingest if 30% of boards change (2 s per changed board, 0.24 s per unchanged) | | about 1.3 min | about 6.5 min | about 65 min | Dominated by changed boards, not pay lookups. Needs the same split at 5,000. |
| Greenhouse pay lookups | 400 budget | fine | **recheck slips** | **recheck slips badly** | Weekly recheck of 836 jobs is about 120 a day today. At 500 companies it is about 1,300 a day, above the 800 the budget allows over two runs, so rechecks run late (about 10 days, not 7). New jobs always come first. At 5,000: raise the budget and run it as its own job. |
| Database size (descriptions) | 11 MB | about 25 MB | about 120 MB | **about 1.2 GB** | The Supabase free tier is 500 MB. At 5,000 companies, store descriptions in object storage or trim closed jobs sooner. At 500 it fits, with closed jobs counted on top (not measured). |
| Feed `feed()` | 22 / 45 ms (p50 / p95) | about 50 / 110 ms | about 200 / 450 ms | **several seconds** | Linear in live jobs because each call scans them. At 500 it needs the per-query cache (already there) and the warm-up. At 5,000 a stored per-card table plus full-text search index, not a live scan. In-memory Postgres is slower than Supabase; native figures are not measured. |
| Cached results | about 27 KB a query | same | same | same | Size is a page, not the board. This is what the redesign fixed. |
| Cache warm-up (24 pages) | | fine | fine | needs more | Cold pages cost one `feed()` call. With many filter combinations, warm only the top ones, as now. |
| Sitemap | 1,401 URLs | 3,100 | 15,500 | **155,000** | One sitemap file may list 50,000 URLs. At 5,000 companies it needs a sitemap index. |
| Home / filters on a phone | 20 cards a page | same | same | same | Paged. The facet lists (countries, categories) grow with companies, not jobs. |
| Admin board list | 45 rows | 100 | 500 | 5,000 | The Boards tab loads every board. At 5,000 it needs paging and a "failing only" filter. |
| Concentration | top 5 companies = 55% of jobs | | | | Cloudflare 294, Datadog 248. The 2-per-company cap keeps one company from filling a page. Adding MongoDB (428) or Elastic (373) would worsen the share, not the page. |

The first thing to break is not the database or the feed. It is **the fixed per-run cost at 5,000 companies (20 minutes of fetching)** and **description storage (1.2 GB)**. Both are known, both have a plain fix, and neither matters before 500 companies.

## 5. Per-board health

`board_state` stores, per company: content hash, listing and kept counts, last checked, last OK, last duration, last error, consecutive failures. The ingest never closes jobs on a failed fetch (unchanged rule); it now also counts the failure. The admin **Boards** tab shows every board worst first: failing (3 runs in a row), stale (no success in 3 days), empty, slow (over 5 s), healthy. The tab shows a badge with the failing count. The rule is `lib/board-health.ts`, with tests.

## 6. New sources, and what is not done

| ATS | API | Status |
|---|---|---|
| SmartRecruiters | Posting API, documented, no key. List of postings, then one request per posting for the job ad (only for titles that could be GTM). | Built, tested on real Optimizely responses. Unknown ids answer 200 with an empty list, so identity is checked from the postings' own company name. |
| Recruitee | Careers Site API, documented, per-company subdomain. | Built, tested on real Apideck responses. Allowed by a strict pattern (one label, then `.recruitee.com`). |
| Workable | Documented endpoint `www.workable.com/api/accounts/{subdomain}?details=true` (it redirects once to `apply.workable.com`). | **Not built.** I do not have a real response with jobs to build the fixture from. My probing of guessed company names hit Workable's throttle ("Too many requests for resources that do not exist"). I stopped. The fetch layer now follows exactly one redirect to another allowed host, so the endpoint will work as documented once a fixture exists. Rule: no fixture from a real response, no adapter. |

The identity check is what stops a lookalike: the Recruitee board named `prisma` is a Dutch care provider called Prisma, not Prisma the database toolkit. Its offers carry the name "Prisma" but link to its own site, so the check rejects it (tested on a real response). A name match alone would have admitted it.

Unknown hosts stay blocked: `lib/ats/new-adapters.test.ts` checks that lookalike and unlisted hosts (`evil.com`, `a.b.recruitee.com`, `recruitee.com.evil.com`, `http://` URLs, the cloud metadata address) are refused before any request.

## 7. What is left

- Apply 0022 and 0023, then re-measure production `feed()` and add the figure to section 3.
- Workable adapter, when a real response is available.
- New companies: the candidate list is in `docs/CANDIDATES.md`. Nothing is added until you approve it and `npm run verify-sources` admits each one.

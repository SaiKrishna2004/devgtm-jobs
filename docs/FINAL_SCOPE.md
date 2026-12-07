# TIME-BOXED FINISH (decided 8 Dec ~1:10 AM: product must be final in 1.2 hours)
1. (0-10 min)  Apply 0025, admin spec, push. Design-critic skipped for admin.
2. (10-45 min) FINAL TASK in one Claude Code run: twice-daily cron; data-quality regression fixes (locations, outlier pay); design quick wins (Batch D items 1-7); Terms + custom 404; screen-reader duplicate fix; apply-type cue; remove test data (FIX_QUEUE 32); README numbers; full Playwright; push.
3. (45-65 min) Claude chat walks the live site in Chrome (desktop) + Sai on phone; only critical fixes after that.
4. (65-72 min) Freeze: tag v1.0.
Cut for time (to ROADMAP): company pages, Batch 2 notifications/expiry/exports, Batch 4, Batch D motion polish and brand alignment beyond quick wins, admin design-critic, sign-in email moved off personal Gmail (mitigated by the spam note).

# Final scope (frozen 7 Dec, Sai + Claude chat)

ORDER (re-prioritised 7 Dec evening, because sourcing is what Part 1 is judged on):
1. Batch 1  Account polish (running)
2. Batch S  Sourcing at scale  <- the priority
3. Batch 3  Admin console v2 (trimmed: overview, review v2, jobs tab, users + suspend, blocklist)
4. Batch 2  Seeker/employer norms (trimmed: company pages, terms, 404 + Grok report items 37a freshness headline, 37b screen-reader duplicate fix, 37c apply-type cue, 37d empty-state broadeners)
5. Batch D  Design direction pass (added 8 Dec after an honest review: the UI is correct but generic)
6. Batch 5  Final QA and freeze
Moved to ROADMAP: Batch 4 = Grok report items 37e hiring-fast sort, 37f For you, 37g landing pages, notifications bell, post expiry, CSV exports.

## Batch S: Sourcing at scale (replaces 2b)
Measured today: 45 companies fetched one after another (~4 min a run, the job has a 15 min cap, so roughly 150
companies max); the feed reads every live job into one cached object and filters in JavaScript.
1. Measure first: time per board, total run time, the size in bytes of the cached feed object, feed response time.
2. Fetch concurrency: a pool (e.g. 6 at a time, at most 2 per ATS host) + retry with backoff on timeouts/5xx only.
3. Skip unchanged boards: hash each board's response; if unchanged, only stamp last_verified_at.
4. Per-board health stored per run; admin flags 3 failures in a row.
5. Adapters behind one interface; add Workable, SmartRecruiters, Recruitee (documented public APIs only).
6. Company pipeline: candidates file -> verify-sources (identity + dev-tool signal) -> admin approves -> live.
   Add ~60 candidates (missing categories + India-founded dev-tool companies); target 90+ verified.
7. Serving: if the cached feed object is near the platform's cache size limit or the feed is slow, move filtering
   and facet counts into Postgres (indexed query + one counts function) instead of JavaScript over all rows.
8. Twice-daily runs; docs/SCALING.md with today's numbers, the limits of each layer, and the path to 5,000 companies.

This is the finish line for Part 1. Anything not listed here goes to ROADMAP.md, not into the build.
Each batch is one Claude Code task. Run them in order. A batch is done only when its checklist passes live.

Checked in the code before writing this: the admin console has 5 tabs (review, reports, ingest, companies, audit);
there are no company pages, no Terms page, no custom 404, and no in-app notifications.

---

## Batch 1: Account polish (FIX_QUEUE 36) — in progress
Name nudge, country select, "My jobs" rename, account menu reads as a menu.

## Batch 2: Seeker and employer norms
What every serious job board has, and we don't yet.
1. Company pages /companies/[slug]: logo, one-liner, website, GitHub stars, open GTM roles (all of them, no
   concentration cap), roles added in 30 days, and a link from every card and job page. In the sitemap.
2. Job page: "More roles at <company>" (up to 4) and "Similar roles" (same family and country, up to 4).
3. Freshness headline (37a), screen-reader duplicate fix (37b), apply-type cue (37c), empty-state broadeners (37d).
4. Direct posts expire after 45 days. The poster sees "Expires in N days" with a one-click Renew (the database
   decides). Expired roles go to Closed, and the ingest's daily run closes them.
5. In-app notifications: a bell in the account menu with an unread count. Events: your role was approved or
   rejected (with the reason), a new applicant on your role, your application status changed. Stored in a
   notifications table (RLS: own rows), written by database triggers, never by the browser.
6. Employer applicants page: filter by status, a CSV export of their own applicants (name, email, status, date,
   LinkedIn; resume links as 10-minute signed URLs), and a "View resume" that never exposes the bucket path.
7. Pages: /terms (plain-English terms of use: what's allowed to post, no fake jobs, we can remove posts, no
   warranty), a custom 404 and error page with a search box and links back, both in the footer.

## Batch 2b: Sourcing v2 (reviewed by Claude chat, 7 Dec)
Today: 45 verified companies (34 Ashby, 10 Greenhouse, 1 Lever) out of 51 candidates; about 2,900 listings a day, 1,400 kept.
Gaps: coverage is small and US-heavy (India is not in the top countries, and there is no India-based dev-tool company);
only 3 ATSs; no retry (a timeout skips that company for the day); 6 candidates failed (Neon, Warp and Axiom matched
the wrong company's board; Stytch and Graphite have no supported board).
1. Coverage: add about 60 more candidates and let verify-sources decide (never hand-trust). Cover missing categories
   (API platforms, observability, security, data infra, dev environments) and India-founded dev-tool companies.
   Target 90+ verified. Unverified names stay out; the report says why.
2. More ATS adapters with documented public job APIs: Workable, SmartRecruiters, Recruitee. Same rules: fixed host
   allowlist, board identity check, apply-URL check, fixtures and tests.
3. Retry: up to 2 retries with backoff and jitter on timeouts and 5xx only (never on 4xx), within the 15 min budget.
4. Alternate slugs for the misses (Neon, Warp, Axiom, Stytch, Graphite); the identity check still decides.
5. Run twice a day (03:17 and 15:17 UTC); the watchdog threshold becomes 14 h.
6. Per-company health: store each board's result per run; the admin Ingest tab shows failing boards and flags any
   company failing 3 runs in a row; the run summary lists them.

## Batch D: Design direction pass (Claude chat review of the live home page, 8 Dec ~1 AM)
Verdict: clean, readable, consistent, but it looks like a well-made template, not a product with taste. The brief asks for design taste.
Seen on the live desktop home page:
1. Three stacked bars before any content (Reo banner, header, profile nudge). Merge the nudge into the account menu (dot + menu item) and keep one slim Reo strip.
2. Plain hero. Replace with a live stats line ("2,267 GTM roles · 98 dev-tool companies · 412 new this week · refreshed 9:50 AM") and one sentence of promise.
3. A grey "–" in the pay column when there is no pay reads like an error. Show nothing, or "Pay not listed" in muted text.
4. The "new" dot is on nearly every card, so it carries no meaning. Show it only for under 24 h, or drop it.
5. "13k ★ 7 open 7 new (30d)" is cryptic. Make it readable: "13k GitHub stars · 7 open roles · hiring fast" with icons and tooltips.
6. Pay is the main thing GTM people scan for. Make it the strongest element on the right (with the Base/OTE tag), with the date under it in the same font family (the mono date clashes).
7. Hierarchy: company name and logo slightly larger; chips quieter (one style, not two).
8. Visual identity: align with Reo.Dev's own site (colours, type weight, accent use) so it feels like a Reo product, not a template. Light mode must look as intentional as dark.
9. Small motion: hover on cards, smooth filter changes, skeletons that match. Nothing flashy.
10. Before/after screenshots at 390 and 1280 px, light and dark, in the PR notes. Sai approves the direction from the first screenshot before the rest is built.

## Batch 3: Admin console v2 (the norm for job-board admins)
1. Overview tab first: live roles, new today and this week, pending reviews (oldest age, red if over 24 h),
   open reports, applications this week, apply clicks this week, sign-ups this week, last ingest status, and Reo
   banner clicks by placement (header, inline, tracker) from UTM link clicks we log server-side. Numbers come
   from database functions, not the browser.
2. Review queue v2: canned rejection reasons (Not a GTM role, Not a dev-tool company, Duplicate, Missing
   info, Looks fake) plus free text; bulk approve or reject with one confirm; an SLA marker per item; the
   poster's history (past posts, approvals, rejections) beside each item.
3. Jobs tab: search every job (title, company, status, source), filter by status and source; open, close,
   reopen any job with a reason; every action is audit-logged. ATS jobs closed by an admin stay closed after
   ingest (fixes FIX_QUEUE 18b).
4. Users tab: search by email or name; see role, intent, sign-up date, posts, applications; actions: make
   admin / remove admin (never yourself, never the last admin), suspend / unsuspend with a reason.
   Suspension is enforced in the database: a suspended user can't post, edit, apply or save, and sees a clear
   notice. Audit-logged.
5. Companies tab v2: edit one-liner, website and logo refresh; mark verified or unverified; opt out (exists);
   "Add a company" takes a careers URL and queues it for the next verify-sources run (never auto-trusted).
6. Blocklist: email domains and addresses that can't sign up or post (uses the existing suppression table),
   managed from admin, audit-logged.
7. Exports: CSV of jobs, companies and the audit log for the admin.
8. Every admin page: the same gate (server + database), loading, empty and error states, and mobile layout.

## Batch 4: Discovery extras (37e-g)
Hiring momentum sort and "Hiring fast" badge; preferences at /welcome and /account with a "For you / All roles"
toggle that applies them as visible filters; landing pages /roles/[family] and /roles/[family]/[country].

## Batch 5: Final QA and freeze
1. /ship-check against SPEC, UX_STANDARD and this file. Every item ticked or moved to ROADMAP with a reason.
2. Design pass of every page (feed, job, company, login, welcome, account, my jobs, post, dashboard,
   applicants, admin tabs, about, privacy, terms, 404) at 360, 390, 1280 px, light and dark.
3. Automated accessibility (axe-core in Playwright) on every page: 0 serious or critical issues.
4. Performance: Lighthouse on home, a job page and a company page (mobile): Performance 90+, Accessibility 95+.
5. Security: security-reviewer on the whole app, Supabase Advisors re-checked, npm audit clean.
6. Cleanup (FIX_QUEUE 32): remove test companies, roles and users from production except the two demo accounts.
7. README and docs final; BUILD_JOURNAL closing entry; tag the release v1.0.

## Not in Part 1 (ROADMAP)
Email alerts, skill tags, company stage and size, PWA and web push, kanban tracker, resume quick match.
Deliberately never: AI match scores, auto-apply, paid listings, scraping aggregators.

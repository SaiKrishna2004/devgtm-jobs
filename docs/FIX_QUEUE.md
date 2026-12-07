# Fix queue (single source of truth)

Rules
- One task in Claude Code at a time. Next prompt only after the last one is committed and pushed.
- Every prompt comes from this file. Tick the box when it is pushed and checked on the live site.
- Anything new found while testing goes to the bottom of this list, not straight into Claude Code.

## Now
- [x] 1. Publish button: fields lost after Preview. Fixed in a092b0e (form remount, noValidate, FormError, Playwright e2e).

## Next, in order
- [x] 2. SECURITY: free-mail domain counts as owning a company. App layer fixed in a092b0e; database layer written as migration 0006 + test 05 (NOT YET APPLIED to Supabase: apply it, then check the live site). Was: database layer (poster_owns_domain + companies.domain check) via migration 0006, because a user can call Supabase directly with their own session and skip our server code. Also: add rediffmail.com, clean up the existing gmail.com company row and the live test job, SQL tests.
- [ ] 3. Forms: red * on required fields, "(optional)" on the rest, errors scrolled into view.
- [ ] 4. Feed: sort control (Newest, Salary high to low, Company A-Z). Default Newest.
- [ ] 5. Feed: filters visible and obvious on mobile, active filter chips with clear-all.
- [ ] 6. Mobile header wraps ("Post / a / job").
- [ ] 7. Login page: "Check your spam folder" line.
- [ ] 8. Docs: SMTP moved Brevo -> Gmail (click tracking), add to SECURITY.md + DECISIONS.md.
- [ ] 9. UI audit (Claude chat, 7 Dec, live site, mobile): see items 11-12.
- [x] 10. (CLAUDE.md committed; search_path now set in migration 0007, apply it) Housekeeping: commit CLAUDE.md (journal rule added by Sai/Claude chat). Set `search_path` on is_free_email_domain() so Security Advisor doesn't flag it (in the next migration).

- [x] 11. (code pushed; needs REVALIDATE_SECRET in Vercel + GitHub, then redeploy) CACHE: the feed only refreshes when a job is changed through the app. Changes made outside it (daily ingest, migrations, SQL) wait up to 1 h. Seen live: "TEST" still on the feed after 0006 made it pending. Fix: secured POST /api/revalidate (secret header, constant-time compare, rate limited) called by ingest at the end of every run.
- [x] 12. (all three parts done) UX pass against docs/UX_STANDARD.md (one task per section, in order: A+B feed, then D+E+F login/post/dashboard incl. confirm on close, then C job page). PART 2 (login, post, dashboard, applicants; A, D, E, F) DONE, needs migration 0007 applied: toasts, confirm dialogs, Reopen, status badges, Closed section, required * and inline errors, steps, check-email state. Remaining: part 3 (job page, C). PART 1 (feed, A+B) DONE: sort, posted-within, checkbox filters, mobile sheet, chips, count, empty state, one-line header. Remaining: D+E+F, then C; also forms (required *) and login spam line. Covers items 3-7:
  - Sort: Newest (default), Highest salary, Company A-Z, in the URL (?sort=).
  - Posted-within filter: 24 h / 7 days / 30 days / any.
  - Mobile filter sheet: real checkboxes or toggles with a selected state, a sticky "Show N roles" button, "Clear all".
  - Active filter chips above the list with an x on each and "Clear all", on mobile and desktop.
  - Empty state with a "Clear filters" button.
  - Header on mobile: one line (from item 6).
  - Required * / (optional) on all forms (item 3). Login: spam folder line (item 7).

- [x] 13. Workflows: bump actions/checkout and actions/setup-node to v5 (GitHub warns Node 20 actions are deprecated). Small, do with the next task.

- [x] 14. (done in the polish task, 7.20; slimmer banner and shorter rows) Feed polish (checked live by Claude chat, 7 Dec): filter sheet order should be Role, Posted within, Territory, Workplace, then More (Founding, Salary) at the bottom. Design-critic leftovers: slimmer mobile Reo banner (one line + link), shorter mobile job rows. Do with the job page task (part 3).

- [ ] 15. Leftovers from the part 2 reviews. DONE: (a) edits to live roles = new post, decided in the guard trigger (migration 0008, apply it); (b) fixed NEXT_PUBLIC_SITE_URL for the sign-in link; (c) 30/h per user on close/reopen/edit. LEFT for part 3: (d) mobile: sticky Preview/Publish bar, confirm-dialog button colours consistent, Turnstile test-mode label overlap; (e) desktop login column alignment with the header.

- [x] 16. (done, 7.20) Login page hint: "Open the link in the same browser you'll use" (Gmail opens links in its own browser). Dashboard card: keep the meta line on one row on mobile (posted date wraps differently per card). Do with part 3.

- [x] 17. Phase 7 part 1: admin console (/admin: review queue with approve/reject + reason, reports, ingest runs, companies opt-out, audit log, header "Admin (n)"). Migration 0009 + SQL test 08. NOT YET APPLIED: apply 0009 BEFORE the deploy goes live (the dashboard now selects rejection_reason). Then make yourself admin with the SQL in the journal. Not yet looked at in a browser with an admin session (design-critic could not review it: no admin screenshots without a real admin).

- [ ] 18. From the admin security review (not blocking): (a) posters can write title/location/salary straight through the API, skipping zod: add DB CHECKs (lengths, salary ranges) in a later migration; (b) closing an ATS job from a report is undone by the next ingest if the job is still on the board: add a `closed_by_admin` flag or document it.

- [x] 19. (done, see journal 7.18; apply nothing, no migration) Found in live admin test (Claude chat, 7 Dec, iPhone):
  - (a) BUG: dashboard showed "No roles yet" for saidata2004 while the admin queue shows TESTJOB posted by that same account. Find why (failed query swallowed?). A failed query must show an error state, never the empty state.
  - (b) Mobile header with "Admin (n)": the Reo mark touches "Post". Needs a layout for 4 nav items at 360-390 px (e.g. move Admin into a menu, or icons).
  - (c) Admin tabs: the first tab ("Review") is scrolled off the left edge on load. The active tab must be visible; consider a select on mobile.
  - (d) Times show UTC ("6 Dec 2026, 21:27" when it was 3:00 AM IST on 7 Dec). Show the viewer's local time, or say "UTC".

- [x] 20. (done per the decisions below, 7.20) Header leftovers from the design-critic (part 3, job page/header polish): (a) signed-out header shows "Dashboard", SPEC §5 says "Sign in": SPEC and UX_STANDARD disagree, decide first; (b) banner wraps to 3 lines at 360 px; (c) "by" hidden next to the Reo mark on mobile and the mark's tap target is ~14 px; (d) uneven gaps/active-route state in the nav. /admin itself could not be screenshotted (needs a real admin session): check it by hand at 390 px.

- [x] 20 decisions (Sai via Claude chat, 7 Dec): signed-out header shows "Sign in", signed-in shows "Dashboard" (update SPEC §5 to match). Reo banner: keep the exact brief copy (it's a requirement) but make it one compact line on mobile: smaller text, link inline. The logo and the Reo mark are one link with a 44 px target. Do with the polish task (items 12 part 3, 14, 16, 20).
- [x] 21. (code pushed; apply migration 0010 BEFORE the deploy goes live; email on status change and alerts NOT done) PHASE 6: "My applications" tracker for seekers (employer-set status on in-app applications, self-tracked ATS applications, saved jobs). Email on status change and alerts only if time allows.

- [x] 22. (b done; a and d written as migration 0011, NOT applied, no app code uses it; c still by hand) Left from the My applications reviews (not blocking): (a) the database has no status transition rules (a candidate can withdraw after an offer, an employer can move offer back to received); (b) the withdraw dialog could say the employer keeps the data until the 180-day purge; (c) /me/applications could not be screenshotted: check by hand at 390 px light/dark; (d) the applications.applicant_user_id FK has no ON DELETE clause.

- [x] 23. (done except two owner decisions: near-duplicate collapse is built but OFF, classifier proposals wait for approval; see journal 7.21) DATA QUALITY (Claude chat audit of the live feed, 7 Dec, pages 1/5/12/25). Each item: find the cause in lib/facts.ts or the ATS mappers, fix it, add a unit test with the real string.
  - Salary suspects: n8n "Renewals Specialist" EUR 20k-50k; LiveKit SDR London GBP 98k-132k; LangChain SDR London GBP 110k; Temporal AE USD 80k-85k. Check: wrong currency (USD OTE read as GBP?), hourly/monthly read as yearly, base vs OTE. Rule: if unsure, show no salary rather than a wrong one.
  - Missing locations: Cloudflare cards show no location, or "Distributed". Map from the ATS offices/location fields.
  - Near-duplicates: Teleport "Enterprise Account Executive - NYC" appears twice (Hybrid 2d ago, Remote 12d ago). dedupe_key includes workplace; decide if same company + same normalized title + same city should collapse to the newest.
  - Classifier edge: "Business Systems Analyst, Sales and Marketing" is in Marketing (should be RevOps or excluded). Review all titles containing Analyst, Operations, Systems.
  - Report: a script that prints salary outliers per currency and role (below p5 / above p95) so this can be checked daily.
- [x] 24. (built 7.24; migration 0014 written, NOT applied; push held) LAUNCH READINESS (checked live, 7 Dec): /about, /privacy, /sitemap.xml and /robots.txt all return 404. No og:image, so links shared on LinkedIn/Slack show no preview (matters: the campaign audience shares links). Add a dynamic OG image (next/og) for home and per job. Signed-out /admin returns HTTP 200 with an empty shell before redirecting (no data leaks, but it should be a real 307). Company logos come from google.com/s2/favicons on every view: this leaks visitor IPs to Google and depends on a third party; cache logos in Supabase Storage during ingest.
  Performance is fine: TTFB 146 ms, load 715 ms, 222 KB JS. Security headers all present.

- [x] 25. Left from the polish pass: (a) item 15 (d, e) not done: sticky Preview/Publish bar on mobile, confirm-dialog button colours, Turnstile label overlap, desktop login alignment; (b) /me/applications and /admin still need a hand check at 390 px light/dark; (c) design-critic nits not done: sticky Apply button contrast in dark, mobile feed rows still taller than the 64-72 px target.

- [x] 26. RELIABILITY (done 7.22; needs Vercel env CRON_SECRET + GITHUB_DISPATCH_TOKEN) (Claude chat, Chrome check of /admin + GitHub Actions, 7 Dec ~13:40 IST): the scheduled daily ingest NEVER fired. Only 2 runs exist, both manual. The cron "17 3 * * *" is on main and looks correct, so GitHub dropped or skipped it (GitHub documents that scheduled runs can be delayed or dropped). A "daily cron" is a brief requirement, so we can't rely on one trigger.
  - Fix: keep the GitHub schedule, and add a backup. A Vercel Cron (Hobby allows once a day) hits a secured route that checks the last ingest_runs row and, if it's older than 20 h, triggers workflow_dispatch through the GitHub API with a fine-grained token (this repo only, Actions: write). Runs are idempotent, so a double run is harmless.
  - Also: the /admin Ingest runs table labels are off. "Listings" shows the kept count (1400) and "Kept (new)" shows new; earlier runs logged 2900 listings. Show Listings, Kept, New and Closed as separate columns.
  - The admin "unfinished" run at 13:35 is fine if it's Claude Code's local ingest for item 23; it should finish or be marked failed after the 15 min timeout.
- Visual check (Claude chat via Chrome, desktop, signed in as admin): /admin review, ingest and audit tabs and /me/applications render cleanly, with local times correct (IST). Mobile width couldn't be emulated in Chrome (window minimum width); Sai checked mobile by hand earlier.

- [x] 27. (done 7.22; migration 0012 written, NOT applied) RECOMMENDED by Claude chat, 7 Dec (pending Sai OK): (a) collapse ON; (b) classifier table approved incl. exclusions and the Operations Manager/Lead -> RevOps rule; (c) salary_basis YES with Base/OTE labels. Decisions needed from the data-quality task (7.21): (a) turn ON near-duplicate collapse (`COLLAPSE_NEAR_DUPLICATES` in lib/jobs.ts; removes 7 cards today, 6 of them Datadog "unknown vs hybrid"); (b) approve the classifier proposals (Executive Assistant, Art Director, Operations Manager titles, Sales Commissions Analyst, GTM data engineer); (c) OTE salaries: 107 Ashby jobs (about 160 across all boards) have OTE-only or commission-without-base pay and are shown with NO salary now; a `salary_basis` column plus an "OTE" label on cards would bring them back accurately (needs a migration and your OK).

- [x] 28. (built 7.23; migration 0013 written, NOT applied; push held; design-critic runs after apply + ingest) Outside feedback (Sai's friend, 7 Dec) + Claude chat's call on each:
  - (1) YES: split "how to order" from "what to show". A sort bar with Sort (Newest / Highest pay) and Date posted (24 h / 7 d / 30 d / Any) as two compact selects next to search; the Filters sheet keeps only real filters. Removes the radio-vs-checkbox mix (5).
  - (2) YES, add a Country filter (searchable, with counts, multi-select) parsed from location ("Remote - US" -> United States + Remote). Keep Territory, because GTM people think in territories, but Country goes first. Jobs open to anywhere show as "Anywhere (remote)".
  - (3) YES: title and meta must share one left edge on mobile and desktop (the "new dot" slot currently indents the title). Put the dot inline after the title, or in the logo corner.
  - (4) NO to star ratings: we have no trustworthy source (scraping Glassdoor breaks their terms, and made-up ratings break our accuracy promise). Show real signals instead: GitHub stars (already stored on companies), open GTM roles at the company, and roles added in the last 30 days. Label each with its source.
  - (5) Covered by (1).
  - (6) Pay filter (Sai, 7 Dec; Claude chat missed it): "Minimum pay" presets ($50k+, $100k+, $150k+, $200k+, $250k+) and a Base / OTE / Either toggle. Different currencies are converted to USD with daily rates fetched during ingest (store the rate and its date) and labelled "approx." when converted. While a pay filter is on, jobs with no pay are hidden, and the count says "+N roles don't list pay" with a link to show them.
  - (7) Seniority filter (Claude chat gap review): deterministic from the title. Entry (SDR/BDR/Associate), Mid (AE, SE, CSM, Manager without Senior), Senior (Senior/Staff/Principal/Lead), Leadership (Director/Head/VP/Chief). Unit tests with real titles.
  - (8) Experience: years_min is already extracted. Offer "0-2 / 3-5 / 6+ years" only if coverage is above 50%; otherwise leave it out and say why in DECISIONS.md.
  - (9) Visa: SPEC says "visa is a chip, never a filter" because the data is sparse. Keep that, and document why.

- [x] 29. (a done 7.24) Found in Claude chat's live check of item 28 (7 Dec ~3 PM, desktop, ?country=United Kingdom&minpay=100):
  - (a) WRONG MEANING: converted figures show "≈€144k–€198k" / "≈£96k–£132k". The € or £ figure is exact; only the USD conversion is approximate. Show the native figure with no "≈". Put the USD estimate in the tooltip ("≈ $214k/yr in USD, approx.") or as small secondary text "≈ $214k".
  - (b) Works: Country first with counts, chips + Clear all (2), "36 roles · +99 roles don't list pay", company signals line (28k ★ · 270 open · 96 new (30d)), concentration row "+10 more roles at Cloudflare", left edges aligned, Level/Pay tooltips explain the rules.

- [x] 30. SAVED SEARCHES, no email (decision by Sai, 7 Dec): a signed-in user saves the current filters and sort under a name (max 20 per user). /me/applications gets a "Searches" tab listing them, each with "N new since you last looked" (posted after last_viewed_at), Open (restores the URL) and Delete (confirm). Uses the existing subscribers/filters idea or a new saved_searches table (RLS: own rows only). Filters are stored as validated JSON (the same parser as the feed URL), never raw query strings.
  Full email alerts (double opt-in, daily/weekly digest, one-click unsubscribe, the never-twice tables) move to the ROADMAP for the "2 more weeks" answer.

- [x] 31. Seen by Claude chat on the live OG image (7 Dec): the layout and the "€205k–€245k OTE" badge look good, but (a) words have double gaps ("Enterprise  Account"), the font word-spacing quirk; load Geist into next/og to fix it; (b) titles with pipe suffixes ("... | Remote | Netherlands") repeat what the meta line says. Strip trailing " | location/workplace" segments for display (cards, job page, OG), keep the raw title stored.
- [x] 32. (done in 40: test companies and roles removed; users left, see journal 7.45) Pre-review cleanup: remove the TESTJOB / TEST- IGNORE test companies and roles from production (admin action or a one-off SQL, logged in the audit log), and check that no test users are left except the two accounts Sai uses for demos.

- [x] 33. Supabase Security Advisor, 40 function-grant warnings: fixed what is ours in migration 0016 (trigger functions private, poster_owns_domain not for anon, private-by-default for new functions), explained the rest in docs/SECURITY.md. Test 14. NOT YET APPLIED: apply 0016, then push.

- [x] 34. (built; migration 0018 NOT YET APPLIED, push held; design-critic not yet run) ACCOUNT BASICS (Sai, 7 Dec: "how can one sign up, no profile page, name, sign out"). Claude chat's miss: UX_STANDARD covered every page but never the account itself. Verified in code: signOut() exists in app/login/actions.ts but NO UI calls it; profiles.full_name is never set or shown; there is no account page and no onboarding.
  - Sign in = sign up: label "Sign in / Sign up"; login copy "New here? The same link creates your account."
  - First sign-in goes to /welcome: name (required), "I'm here to: find a job / hire / both", optional current title, country, LinkedIn URL. Hirers see their company detected from the email domain (or the free-mail note). Skippable except name. Then send them to `next`.
  - Header account menu (initials avatar): name + email, My applications, Saved searches, Dashboard (if hiring), Account, Admin (n) (if admin), Sign out. Mobile: the same menu in the sheet.
  - /account: edit profile; default resume (private bucket, PDF, 5 MB, reused to prefill Apply); email shown read-only; Sign out; Sign out of all devices; Download my data (JSON: profile, applications, saved jobs, searches); Delete account (typed confirmation, deletes profile, saved items, searches and the user's own resumes; applications already sent stay with the employer until the 180-day purge, as the privacy page says; done server-side with the service role in one place, audit-logged).
  - Apply form prefills name, email and default resume.
  - Privacy page updated to match.

- [x] 35. Migration 0017 (revoke the unused confirm_subscription / unsubscribe RPCs), SECURITY.md lists the 20 remaining Advisor warnings, README for reviewers. Also fixed in the same pass: /privacy still described email alerts (not built) and did not mention saved searches (built). NOT YET APPLIED: apply 0017, then push.

- [x] 36. (built; migration 0019 NOT YET APPLIED, push held) Claude chat's walkthrough as admin in Chrome (7 Dec ~6:20 PM, desktop). Works: avatar menu (name/email, My applications, Saved searches, Dashboard, Account, Admin (0), Sign out); /account sections (profile, default resume, sign out / all devices, download data, delete with "Admin accounts can't be deleted here"); Searches tab empty state; Reo tracker banner. Fix:
  - (a) Accounts created before 0018 have no name and are never sent to /welcome (only first sign-in is). Show a one-line "Add your name to finish your profile" nudge on signed-in pages until full_name is set, and the menu says "Your account" meanwhile.
  - (b) Country on /welcome and /account is free text. Use the same country list as the feed filter (searchable select), so profile data is clean.
  - (d) Sai couldn't find Sign out (7 Dec): it sits inside the avatar menu, which isn't obviously a menu. Make the trigger read as one: on desktop show the first name + a chevron next to the avatar; on mobile the avatar gets a chevron too. Keep Sign out as the last item and on /account.
  - (c) Naming: the page is "My applications" but holds Saved jobs and Saved searches too. Rename to "My jobs" (tabs: Applied here, Tracking, Saved, Searches); menu items point to the tabs. Keep /me/applications as a redirect.

- [ ] 37. [Scheduled 7 Dec: a-d in FINAL_SCOPE Batch 2; e-g moved to ROADMAP] From the Grok gap analysis (reviewed by Claude chat, 7 Dec). Most of its P0s were already built (it fetched the site without running JavaScript). Worth doing:
  - (a) Freshness headline: "1,258 GTM roles at 45 companies · refreshed today 9:50 IST · 86 new this week" (real numbers from the DB).
  - (b) Accessibility: cards render the mobile and desktop meta twice in the DOM ("Posted 2d ago" twice), so screen readers read it twice. Hide the inactive copy with aria-hidden, or render once.
  - (c) Apply-type cue on cards and the job page: "Apply here" (direct post, in-app, prefilled) vs "Apply on company site". Direct posts sort first within equal dates only if that's honest (no ranking tricks).
  - (d) Empty state v2: offer the one-click broadeners that would return results ("Remove $150k+ (shows 42)", "Show Hybrid too", "All Sales roles").
  - (e) "Hiring fast" signal: a sort option "Hiring momentum" (company roles added in the last 30 days) and a small "Hiring fast" badge for the top decile. Data already exists. Fits Reo's intent-signal story.
  - (f) Preferences -> "For you": /welcome and /account store preferred role families, countries, workplace and minimum pay; the feed gets a "For you / All roles" toggle that applies them as normal filters (transparent, no scoring).
  - (g) SEO landing pages: /roles/[family] and /roles/[family]/[country] (e.g. /roles/sales/united-kingdom) with real counts, in the sitemap. Useful for the launch campaign.
  Roadmap, not now: email alerts (decided), skills/stack tags, company stage/size (needs a trusted source; Reo data could power it), PWA/web push, kanban tracker. Not doing: AI match %, auto-apply, WhatsApp bot, referral graph (they conflict with "accurate, no AI scoring" or need scale we don't have).

- [x] 38. BATCH S: SOURCING AT SCALE (FINAL_SCOPE; measured 7 Dec: boards take 31 s of a 250-305 s run, the rest is Greenhouse pay lookups and logo refresh; cached feed object 1.68 MB of the 2 MB platform limit). Hard rule: no new companies until step 2 is live and re-measured. Order: (1) ingest work per run: board hash + skip unchanged, pay lookups only for new/changed/weekly (pay_checked_at), logos only when missing or 7 days old, pool of 6 (2 per ATS host) + retry on timeouts/5xx only, re-measure (migration 0020); (2) feed in Postgres: filter, sort, pagination, near-duplicate collapse, company cap and facet counts in SQL, security invoker, p50/p95 before/after, identical results for 20 real filter URLs (migration 0021); (3) per-board health + admin flag at 3 failures, Workable/SmartRecruiters/Recruitee adapters (documented public APIs, real fixtures, unknown hosts stay blocked), candidate list shown to Sai BEFORE verify-sources, docs/SCALING.md with projections at 100/500/5,000 companies. Migrations: write, hold the push.
- [x] 39. ADMIN CONSOLE V2 (FINAL_SCOPE Batch 3, trimmed by Sai 8 Dec: Companies v2 and CSV exports are NOT in this task). (a) Overview tab first: live roles, new today / this week, pending (oldest age, red over 24 h), open reports, applications and apply clicks this week, sign-ups this week, last ingest status, failing boards, Reo banner clicks by placement logged server-side. (b) Review queue v2: canned reasons + free text, bulk approve/reject with one confirm, SLA marker, poster history. (c) Jobs tab: search and filter every job; close/reopen any with a reason; an admin-closed ATS job stays closed after ingest (closes 18b). (d) Users tab: search; role, intent, sign-up date, posts, applications; make/remove admin (never yourself, never the last admin); suspend/unsuspend with a reason, enforced in the database. (e) Blocklist of emails and domains using email_suppression, enforced at sign-up and posting. Every action audit-logged; same gate, states and mobile layout. Migration 0025: write it, HOLD THE PUSH until Sai confirms it is applied. Security-reviewer and design-critic (light and dark). Journal 7.41. Full Playwright incl. writes.
- [x] 40. FINAL TASK (time box 35 min, 8 Dec): (1) ingest twice a day (add 15:17 UTC cron, watchdog 14 h), (2) data quality: locations + pay outliers, audit before/after, (3) Batch D quick wins 1-7, (4) /terms + custom 404 + footer links, (5) screen-reader duplicate Posted + apply-type cue, (6) /about accuracy + possessives + footer credit, (7) remove test data from production (keep saidata2004 + one demo seeker, audit-logged) = FIX_QUEUE 32, (8) README numbers, journal, full Playwright, push. No migration unless unavoidable.
- [x] 41. Last polish before freeze (15 min): (1) hero count = list count = About (one query), tested; (2) hero on mobile as two lines with 'Refreshed today, 1:28 AM'; (3) one logo container everywhere; (4) remove the purple new dot from cards. Check 390/1280, light/dark.
- [x] 42. v1.1 (25 min, no migrations): company pages /companies/[slug] (all live roles, sort/date, links from cards/job page, sitemap, 404, OG); job page 'More roles at <company>' and 'Similar roles'; empty-state broadeners with counts.

## Then
- [ ] Phase 6: saved jobs + tracker, alerts, resume quick match
- [ ] Phase 7: admin, audit log, sitemap, about, privacy, Security Advisor, ship-check, README
- [ ] Part 2: launch plan slides

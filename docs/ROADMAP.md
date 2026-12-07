# Roadmap: "what would you add in 2 more weeks"

Everything here is deliberately NOT built (see docs/SPEC.md §6). Ordered by value per day of work.

## 1. Email job alerts (about 4 days)
Saved searches (item 30, built) already store the filters. Alerts turn them into email.

- **Re-grant first.** Migration 0017 revoked EXECUTE on `confirm_subscription(uuid)` and `unsubscribe(uuid)` from anon and signed-in users,
  because nothing calls them yet. The alerts migration must grant both back (`grant execute ... to anon, authenticated`) and update test 14.
- **Double opt-in.** Signing up creates a `subscribers` row with `confirmed = false`. We send one email with a confirm link
  (`confirm_token`, a uuid). Nothing else is sent until the link is clicked (`confirm_subscription`, already in 0001).
  Unconfirmed rows are purged after 7 days.
- **Cadence.** Each subscriber picks daily or weekly (weekly = Monday 08:00 in their timezone, default UTC). A digest is built from
  the saved search's filters through the same `parseFilters`/`matches` code as the board, so the email and the page can never disagree.
  One email per digest, up to 20 roles, "N more" link back to the board. No email when there is nothing new.
- **Never twice.** `alert_sends (subscriber_id, job_id)` (migration 0002) is written in the same transaction as the send; a role
  already in it is never included again, even after a re-post. Closed roles are dropped before sending.
- **One-click unsubscribe.** Every email carries a footer link and the `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  headers (RFC 8058), both pointing at `unsubscribe(token)` (0001). No login, no confirmation page needed; it works on first click.
- **Suppression forever.** Bounces and spam complaints write to `email_suppression` (0002); a trigger blocks re-subscribing those addresses.
- **Sending.** Brevo SMTP (free tier, 300 a day) from a second GitHub Actions job after the daily ingest, so new roles are known.
  Secrets only in Actions, never in the web app. Rate cap per run and a dry-run mode that prints instead of sending.
- **Privacy.** Email is stored only for confirmed subscribers; unsubscribed addresses keep only the suppression hash.
- **Tests.** SQL tests for token handling and never-twice; a unit test that a digest for a fixed fixture is byte-stable.

## 2. Sources and data quality (about 3 days)
- Workable adapter. Documented endpoint: `www.workable.com/api/accounts/{subdomain}?details=true` (redirects once to `apply.workable.com`; the fetch layer already allows that one redirect). Blocked on a fixture from a real response with jobs, and on a polite probe: Workable throttles repeated requests for boards that do not exist.
- Workday and custom careers-page adapters (many mid-size dev-tool companies are not on Ashby, Greenhouse or Lever).
- Company discovery: a weekly report of companies with 3+ GTM roles we do not track yet, for the owner to approve.
- Location parsing for the 3% region-only strings; per-country salary sanity bands (item 28 FX work).
- DB CHECKs on poster-written fields and a `closed_by_admin` flag so an admin close survives the next ingest (FIX_QUEUE 18).

## 3. Candidate side (about 3 days)
- Resume quick match: rules in the browser, never a paid API, nothing uploaded.
- Google sign-in (15 minutes; magic links stay).
- Talent profiles and one-click apply: needs moderation and privacy work first.

## 4. Employer side and media (about 4 days)
- Paid or featured listings once there is an audience to sell to.
- Hiring-signals dashboard, a GTM Comp Index and a weekly Hiring Index. The data is already collected (`company_hiring_signals` view,
  salary fields, FX-normalised `pay_usd`). This is the media asset for Reo.
- Reo conversion tracking beyond UTM links (which banner placement converts).

## 5. Operations
- Error monitoring and an uptime check on the watchdog; alert to the owner when ingest fails twice.
- Remove test companies from production (FIX_QUEUE 32).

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
- [ ] 9. Full UI audit findings (to be added).

## Then
- [ ] Phase 6: saved jobs + tracker, alerts, resume quick match
- [ ] Phase 7: admin, audit log, sitemap, about, privacy, Security Advisor, ship-check, README
- [ ] Part 2: launch plan slides

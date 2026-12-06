---
description: Pre-demo audit. Security, accuracy, design, deliverables.
---
Run this checklist and report pass/fail with a fix for every fail. Use the `security-reviewer` and
`design-critic` subagents for their parts, in parallel.

Deliverables (from the assignment):
- [ ] Live Vercel URL loads, no console errors
- [ ] Daily cron exists and its last run succeeded (GitHub Actions)
- [ ] Every job shows title, company, logo, location, salary (or "Not disclosed"), description, apply link
- [ ] Employer can sign up and post; seeker can browse and apply
- [ ] Reo logo and banner visible, banner links carry UTM params
- [ ] Nice to have: alerts signup, saved jobs + tracker

Accuracy: pick 5 random live jobs, open their apply_url, confirm each is open on the company's own site.
Security: run the security-reviewer against docs/SECURITY.md. Grep the client bundle for "service_role".
Design: design-critic on home, job page, post form, dashboard, at 1280px and 390px, light and dark.
README explains sourcing, security, how to run. BUILD_LOG is filled in.

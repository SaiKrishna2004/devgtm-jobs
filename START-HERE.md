# Start here, Sai

1. Read the assignment summary below (2 min).
2. Do SETUP.md (30 min).
3. Open Claude Code in this folder and run `/phase 1`. Then `/clear` and `/phase 2`, and so on to 7 (docs/PLAN.md).

## The assignment (Reo.Dev, GTM Engineer + Growth Content)
Part 1: a job board for GTM people at dev-tool and infra companies. Claude Code, GitHub, Vercel, Supabase,
free tiers. Daily cron that pulls new jobs. Title, company, logo, location, salary, description, apply link.
Only real, live jobs from genuine dev-tool companies, and explain how we check. Simple UI with taste.
Companies sign up and post; seekers browse and apply. Reo logo + banner. Nice to have: alerts, saved jobs.
Part 2: launch campaign plan (slides): channels, angle + copy + asset per channel, sequencing, metrics,
recurring promotion. Review call covers: Vercel + Claude Code setup, sourcing, security, how built,
improvements, 2 more weeks + a media asset Reo can own, launch plan walkthrough.

## Our edge (what most candidates won't do)
- Accuracy is designed in: jobs only from each company's own careers API, 5 layers of checks, daily liveness.
- Security is tested, not claimed: RLS and "never twice" tests in supabase/tests.
- Easy to use: filters live in the URL, "Alert me for this search", resume quick match that never leaves the browser.
- Google for Jobs markup on every job: distribution built into the product.
- A real Claude Code setup to show: CLAUDE.md, /phase commands, two review subagents, .env reads blocked.
- Every choice has a reason written down: docs/DECISIONS.md. Read it before the call.

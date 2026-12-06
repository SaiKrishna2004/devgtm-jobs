# Decisions: what we chose, what we didn't, and why

Use this to answer "why X and not Y" on the call. Each line: choice, alternative rejected, reason.

## Sourcing
| Choice | Rejected | Why |
|---|---|---|
| Public ATS APIs (Ashby, Greenhouse, Lever) per company | Scraping HTML with Firecrawl or Playwright | JSON APIs are stable, free, fast, and only list open jobs. HTML scraping breaks when sites change |
| Company's own careers page only | LinkedIn, Indeed, aggregators | Aggregators repost stale and duplicate jobs. LinkedIn bans scraping. Our Apply goes to the real form |
| Curated list of dev-tool companies, verified by script | "Any company with DevRel in a title" | Accuracy over volume. The brief says real jobs from genuine dev-tool companies |
| Rules-based classifier, unit-tested | LLM classification | Free, instant, auditable. We can show exactly why a job was included |
| Close jobs only after a successful fetch | Close anything not seen today | A failed fetch must never wipe live jobs |
| 1 request per board, 300ms gap, named User-Agent | Fast parallel crawl | Be a polite citizen of public APIs |

## Infrastructure
| Choice | Rejected | Why |
|---|---|---|
| GitHub Actions cron | Vercel Cron, Supabase pg_cron + Edge Functions | Free minutes, full logs, manual run button for the demo, service key never touches the web app. Vercel Hobby crons and function time limits are tight |
| Next.js App Router on Vercel | Vite SPA, Lovable | Server rendering for SEO and Google for Jobs, Server Actions keep logic on the server, native Vercel deploy |
| Supabase Postgres + RLS | Firebase, custom API | Relational data, security in the database itself, auth + storage in one free tier |
| Database triggers for trust (job status, guarded columns) | App-code checks | A rule in the database can't be skipped by a buggy page or a crafted request |

## Product
| Choice | Rejected | Why |
|---|---|---|
| Browse and apply without an account | Forced sign-up | Friction kills job boards. Accounts only for saving, tracking, posting |
| Magic links | Passwords, Google OAuth | Nothing to leak, no reset flows. OAuth is a later add |
| Verified employer = company email domain | Manual approval for all | Instant for real employers, queue for everyone else |
| Filters in the URL | Client-only state | Shareable searches, back button works, crawlable, same object powers alerts |
| Alerts = saved search | Separate alert settings form | One concept to learn. "Alert me for this search" |
| Resume match in the browser with rules | Upload + AI parsing | Free, private (file never leaves the device), instant. Honest chips instead of a fake "92% match" |
| "Not disclosed" for missing salary | Estimating salary | We never show a number the company didn't publish |
| Deterministic fact chips (founding, years, visa) | AI summaries | Free and exact; shown only when the text says it |
| One card per role across cities | One row per location | Cleaner list, no fake volume |

## Security and trust
| Choice | Rejected | Why |
|---|---|---|
| RLS on every table, tested on Postgres | Trusting the UI | Proven: anon can't read subscribers, employers can't post for others, nobody self-promotes to admin |
| Write-only public tables (applications, subscribers, clicks, reports) | Readable tables | Public can add, never list |
| Private resume bucket + signed URLs | Public links | Only the job's poster can open a resume, for minutes |
| Sanitize job HTML on ingest | Render raw HTML | Third-party HTML is untrusted |
| Permanent email suppression | Re-subscribe allowed | Respect unsubscribes, protect sender reputation |
| Claude Code denied from reading .env | Trusting the model | Keys never enter the model's context |
| Anon key read-only; public writes via Server Actions | Public RLS insert policies | The anon key is public by design, so anyone could script direct inserts and skip our bot check. Now every public write passes Turnstile, zod and a rate limit |
| Rate limits in Postgres | Upstash Redis, Vercel KV | No extra vendor or account; good enough at our scale; one function, tested |
| Cloudflare Turnstile | reCAPTCHA, hCaptcha | Free, no puzzles for real users, privacy-friendly |
| Hashed IPs, deleted after 2 days; applications deleted after 180 days | Keeping everything | Store the minimum; less data, less risk |
| Resumes download via 10-min signed URLs | Inline PDF preview | A malicious PDF never renders inside our site's origin |
| Admin audit log | Trust the admin | Every approve, reject and opt-out is traceable |
| CI with audit + secret grep | Manual checks | Catches a leaked key or vulnerable package before deploy |

## Claude Code setup
| Choice | Why |
|---|---|
| Short CLAUDE.md that points to docs | Small context = cheaper, sharper; Pro plan limits |
| `/phase` command, one fresh session per phase | Predictable scope, easy to review, cheap |
| `security-reviewer` and `design-critic` subagents | Independent review before shipping, in parallel |
| Spec, schema and tests written before code | Claude builds against decisions instead of making them |

## Known limits (say them before they ask)
- ~50 companies, so a few hundred jobs, not thousands. The brief asked for a working loop, not volume.
- Workday and custom careers pages aren't covered yet (adapter per ATS is the next step).
- Supabase's built-in mailer is rate-limited on free; Brevo SMTP is the fix.
- GitHub pauses cron after 60 days of no repo activity; the daily run's own commit prevents that.

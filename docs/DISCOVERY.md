# Where the companies come from (and how discovery would scale)

Written 8 Dec by Claude chat with Sai. Honest version.

## Today
1. Seed list: `data/companies.seed.json`, written by hand.
   - The first 51 names were chosen during planning from known dev-tool and infra companies.
   - The next 70 came from Claude Code guessing about 290 dev-tool company names and asking each supported
     job system's public API whether a board with that name exists (`docs/CANDIDATES.md`). Sai approved the list
     minus Optimizely (sells to marketers) and Cerebras (hardware).
2. Gate: `npm run verify-sources`. A company is admitted only if its job board belongs to it (identity check:
   board name and site match the company) and it has a developer signal (GitHub org or docs site).
   Rejected so far include Axiom (board belongs to Axiom Law), Neon (Neon Pay), Warp (warp.co), Oligo (Oligo Space),
   Speakeasy (domain mismatch, no manual override), Postman (no public board found).
3. Result: 110 verified companies, 98 with live GTM roles (8 Dec).

## The gap
Fetching, checking and refreshing are automated. Discovering new company names is not: it starts from a list
someone thought of. That limits coverage more than any technical layer does.

## How discovery would scale (roadmap)
All sources feed the same gate: candidate -> verify-sources -> admin approves -> live.
1. GitHub: organisations with many stars and a commercial product (pricing page, docs site).
2. Public startup and VC portfolio lists, filtered to developer tools and infrastructure.
3. Reo.Dev's own data: Reo tracks developer-tool companies as its customers' market, so it could feed candidates directly.
4. Self-serve "Add your company": an employer submits a careers URL; it is queued for verification, never auto-trusted.
5. Board-name probing at scale: try each candidate's name variants on every supported job system (what Claude Code did by hand).

## Known coverage limits
- Workday and custom careers pages (for example BrowserStack, Hasura): no documented public job API, so not covered.
  Supporting them would mean scraping HTML, which this project avoided on purpose.
- Workable: adapter not built yet (no real fixture to test against).

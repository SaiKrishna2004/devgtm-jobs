---
description: Start build phase N from docs/PLAN.md
argument-hint: <phase number 1-7>
---
We are starting phase $ARGUMENTS of docs/PLAN.md.

1. Read docs/PLAN.md (only the phase $ARGUMENTS prompt and the rules at the top) and the SPEC/SOURCING/SECURITY
   sections that phase names. Read nothing else unless needed.
2. Check the current state: `git log --oneline -5` and the files the phase touches.
3. Write a short plan (max 10 bullets) and wait for my OK.
4. Build in small steps. Run `npm run build` at the end. Fix errors.
5. Tick the phase in docs/PLAN.md, add one line to docs/BUILD_LOG.md (what you built, one decision and why), commit.
6. Tell me in 3 lines what changed and what I should check in the browser.

-- 0023: two more applicant tracking systems with documented public APIs (FIX_QUEUE 38, step 3): SmartRecruiters (Posting API) and
-- Recruitee (Careers Site API). Workable is not here yet: its adapter waits for a real response to build the fixture from.
-- The check is a closed list on purpose: a company can only name an ATS the ingest has an adapter for, and the adapters only talk to
-- fixed hosts (lib/ats/http.ts).
alter table public.companies drop constraint if exists companies_ats_check;
alter table public.companies add constraint companies_ats_check
  check (ats in ('greenhouse', 'ashby', 'lever', 'smartrecruiters', 'recruitee', 'direct'));

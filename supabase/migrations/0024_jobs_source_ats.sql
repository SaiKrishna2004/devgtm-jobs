-- 0024: jobs.source must allow the two ATS values added to companies.ats in 0023. Missed there: the first Recruitee company (Apideck) was
-- admitted by verify-sources and then failed on its first write, "violates check constraint jobs_source_check". The ingest handled it as
-- designed (one failed board, nothing closed, the rest of the run unaffected) and the failure showed on the admin Boards tab.
alter table public.jobs drop constraint if exists jobs_source_check;
alter table public.jobs add constraint jobs_source_check
  check (source in ('greenhouse', 'ashby', 'lever', 'smartrecruiters', 'recruitee', 'direct'));

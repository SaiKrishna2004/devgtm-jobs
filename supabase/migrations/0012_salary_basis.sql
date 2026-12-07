-- DevGTM Jobs: say what a salary figure IS.
-- 'base' = base salary, 'ote' = on-target earnings (base + commission), null = the source does not say.
-- Before this, OTE figures had to be hidden because a card could not label them (docs/BUILD_JOURNAL 7.21).
-- Also: ingest_runs gets the number of listings fetched, so the admin table can show Listings and Kept separately.
-- Additive and nullable: existing rows are unchanged until the next ingest fills them in.
-- DEPLOY ORDER: apply this BEFORE the app deploy (the feed query now selects salary_basis).

alter table public.jobs
  add column salary_basis text check (salary_basis in ('base', 'ote'));

alter table public.ingest_runs
  add column jobs_listed integer;

-- DevGTM Jobs: job facts that make the board easy to use for GTM people, and job reports

-- Job facts pulled from the description at ingest (deterministic regex, no AI cost)
alter table public.jobs
  add column region        text check (region in ('north_america','emea','apac','latam','global')),
  add column is_founding   boolean not null default false,   -- "Founding AE", "first marketing hire"
  add column years_min     smallint check (years_min between 0 and 30),
  add column visa_sponsorship boolean;                        -- true = offers, false = explicitly does not

create index jobs_region_idx   on public.jobs (region)      where status = 'live';
create index jobs_founding_idx on public.jobs (is_founding) where status = 'live';

-- Company context: GitHub stars of the top public repo (from the GitHub API in verify-sources). Real data only.
alter table public.companies add column github_stars integer;

-- Seekers report broken or wrong jobs: a fifth accuracy layer, crowd-checked
create table public.job_reports (
  id          bigserial primary key,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  reason      text not null check (reason in ('closed','not_gtm','not_devtool','wrong_info','spam')),
  note        text check (length(note) <= 500),
  created_at  timestamptz not null default now()
);
alter table public.job_reports enable row level security;
create policy reports_insert     on public.job_reports for insert with check (true);
create policy reports_admin_read on public.job_reports for select using (public.is_admin());

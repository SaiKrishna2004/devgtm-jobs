-- DevGTM Jobs: initial schema
-- Run once in Supabase: SQL Editor -> paste -> Run.
-- Every table has Row Level Security ON. The ingest job uses the service role key
-- (server-side only, GitHub Actions secret), which bypasses RLS by design.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  role        text not null default 'member' check (role in ('member','admin')),
  created_at  timestamptz not null default now()
);

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------------------
-- Companies: only genuine dev-tool / infra companies
-- ---------------------------------------------------------------------------
create table public.companies (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique,
  name                text not null,
  domain              text not null unique,           -- e.g. supabase.com
  website             text,
  logo_url            text,
  one_liner           text,                           -- what they sell, one line
  category            text,                           -- e.g. database, observability, AI infra
  github_org          text,                           -- evidence it is a dev-tool company
  docs_url            text,                           -- evidence it is a dev-tool company
  ats                 text not null default 'direct' check (ats in ('greenhouse','ashby','lever','direct')),
  ats_slug            text,                           -- board token on the ATS
  devtool_verified    boolean not null default false, -- passed the devtool checks
  verification_notes  text,
  created_by          uuid references auth.users(id),
  created_at          timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------------
create table public.jobs (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id) on delete cascade,
  source            text not null check (source in ('greenhouse','ashby','lever','direct')),
  external_id       text not null,                  -- ATS job id, or a uuid for direct posts
  title             text not null,
  role_family       text not null check (role_family in
                      ('sales','solutions','devrel','marketing','revops','customer_success','partnerships')),
  seniority         text check (seniority in ('entry','mid','senior','lead','exec')),
  location          text,
  workplace         text not null default 'unknown' check (workplace in ('remote','hybrid','onsite','unknown')),
  salary_min        integer,
  salary_max        integer,
  salary_currency   text,
  salary_period     text check (salary_period in ('year','month','hour')),
  description_html  text,                           -- sanitized before insert
  apply_url         text,                           -- null for direct posts (apply in-app)
  posted_at         timestamptz,
  first_seen_at     timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  last_verified_at  timestamptz not null default now(),
  closed_at         timestamptz,
  status            text not null default 'live' check (status in ('live','pending','closed','rejected')),
  posted_by         uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  unique (source, external_id)
);

create index jobs_live_idx     on public.jobs (status, posted_at desc);
create index jobs_family_idx   on public.jobs (role_family) where status = 'live';
create index jobs_company_idx  on public.jobs (company_id);

-- Does the signed-in user's email domain match this company's domain?
-- (Supabase only issues a session after the email is confirmed, so the domain is proven.)
create or replace function public.poster_owns_domain(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.companies c
    where c.id = p_company
      and lower(split_part(coalesce(auth.jwt()->>'email',''), '@', 2)) <> ''
      and (lower(split_part(auth.jwt()->>'email', '@', 2)) = lower(c.domain)
           or lower(split_part(auth.jwt()->>'email', '@', 2)) like '%.' || lower(c.domain))
  );
$$;

-- Direct posts: the server decides 'live' vs 'pending'. The client never sets status.
create or replace function public.guard_direct_jobs()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source <> 'direct' or auth.uid() is null then
    return new;                         -- ingest (service role) and admin SQL pass through
  end if;
  if tg_op = 'INSERT' then
    new.posted_by   := auth.uid();
    new.external_id := gen_random_uuid()::text;
    new.apply_url   := null;            -- direct posts are applied to in-app
    new.status      := case when public.poster_owns_domain(new.company_id) then 'live' else 'pending' end;
  else                                  -- UPDATE
    if public.is_admin() then return new; end if;
    new.posted_by  := old.posted_by;    -- cannot hand a job to someone else
    new.company_id := old.company_id;
    new.source     := old.source;
    if new.status = 'live' and old.status <> 'live' and not public.poster_owns_domain(new.company_id) then
      raise exception 'Only a verified company email can publish this job';
    end if;
    if new.status = 'rejected' then new.status := old.status; end if;
  end if;
  return new;
end $$;

create trigger jobs_guard_direct
  before insert or update on public.jobs
  for each row execute function public.guard_direct_jobs();

-- ---------------------------------------------------------------------------
-- Seekers: saved jobs + tracking
-- ---------------------------------------------------------------------------
create table public.saved_jobs (
  user_id     uuid not null references auth.users(id) on delete cascade,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  stage       text not null default 'saved' check (stage in ('saved','applied','interviewing','offer','rejected')),
  notes       text,
  updated_at  timestamptz not null default now(),
  primary key (user_id, job_id)
);

-- In-app applications (only for direct posts; ATS jobs apply on the company's own form)
create table public.applications (
  id                 uuid primary key default gen_random_uuid(),
  job_id             uuid not null references public.jobs(id) on delete cascade,
  applicant_user_id  uuid references auth.users(id),
  name               text not null check (length(name) between 1 and 120),
  email              text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  linkedin_url       text,
  resume_path        text,      -- storage path in the private 'resumes' bucket
  note               text check (length(note) <= 2000),
  created_at         timestamptz not null default now()
);

-- Email alerts (no account needed)
create table public.subscribers (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  filters        jsonb not null default '{}'::jsonb,   -- the same filter object as the browse page URL
  confirm_token  uuid not null default gen_random_uuid(),
  confirmed      boolean not null default false,
  unsubscribed   boolean not null default false,
  created_at     timestamptz not null default now()
);

-- Outbound apply clicks (growth metric: apply-through rate)
create table public.apply_clicks (
  id          bigserial primary key,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  user_id     uuid references auth.users(id),
  created_at  timestamptz not null default now()
);

-- Audit trail of every daily run
create table public.ingest_runs (
  id                 bigserial primary key,
  started_at         timestamptz not null default now(),
  finished_at        timestamptz,
  companies_checked  integer default 0,
  jobs_seen          integer default 0,
  jobs_new           integer default 0,
  jobs_closed        integer default 0,
  errors             jsonb default '[]'::jsonb
);

-- ---------------------------------------------------------------------------
-- Hiring signal view (the Reo angle): GTM hiring velocity per company
-- ---------------------------------------------------------------------------
create view public.company_hiring_signals with (security_invoker = true) as
select c.id, c.slug, c.name, c.domain, c.category,
       count(*) filter (where j.status = 'live')                                        as open_gtm_roles,
       count(*) filter (where j.first_seen_at > now() - interval '30 days')             as gtm_roles_opened_30d,
       array_agg(distinct j.role_family) filter (where j.status = 'live')               as families_hiring,
       max(j.first_seen_at)                                                             as last_new_role_at
from public.companies c
join public.jobs j on j.company_id = c.id
group by c.id;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.companies    enable row level security;
alter table public.jobs         enable row level security;
alter table public.saved_jobs   enable row level security;
alter table public.applications enable row level security;
alter table public.subscribers  enable row level security;
alter table public.apply_clicks enable row level security;
alter table public.ingest_runs  enable row level security;

-- profiles: you see and edit only yourself; nobody can make themselves admin
create policy profiles_self_read   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_self_update on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = 'member');

-- companies: public read; signed-in employers create their own; owner or admin edits
create policy companies_read   on public.companies for select using (true);
create policy companies_insert on public.companies for insert to authenticated
  with check (created_by = auth.uid() and ats = 'direct' and devtool_verified = false);
create policy companies_update on public.companies for update to authenticated
  using (created_by = auth.uid() or public.poster_owns_domain(id) or public.is_admin());

-- Employers may edit their company's profile (one-liner, logo, website) but never its identity or trust flags.
create or replace function public.guard_company_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.slug := old.slug; new.domain := old.domain; new.ats := old.ats; new.ats_slug := old.ats_slug;
  new.devtool_verified := old.devtool_verified; new.created_by := old.created_by;
  return new;
end $$;
create trigger companies_guard_update
  before update on public.companies
  for each row execute function public.guard_company_update();

-- jobs: anyone sees live jobs; posters see their own; admins see all
create policy jobs_read   on public.jobs for select
  using (status = 'live' or posted_by = auth.uid() or public.is_admin());
create policy jobs_insert on public.jobs for insert to authenticated
  with check (source = 'direct'
              and (public.poster_owns_domain(company_id)
                   or exists (select 1 from public.companies c where c.id = company_id and c.created_by = auth.uid())
                   or public.is_admin()));
create policy jobs_update on public.jobs for update to authenticated
  using (posted_by = auth.uid() or public.is_admin())
  with check (posted_by = auth.uid() or public.is_admin());
create policy jobs_delete on public.jobs for delete to authenticated
  using (posted_by = auth.uid() or public.is_admin());

-- saved_jobs: strictly your own
create policy saved_all on public.saved_jobs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- applications: anyone may apply to a LIVE DIRECT job; only the poster (or the applicant) can read
create policy applications_insert on public.applications for insert
  with check (exists (select 1 from public.jobs j
                      where j.id = job_id and j.status = 'live' and j.source = 'direct')
              and (applicant_user_id is null or applicant_user_id = auth.uid()));
create policy applications_read on public.applications for select to authenticated
  using (applicant_user_id = auth.uid()
         or exists (select 1 from public.jobs j where j.id = job_id and j.posted_by = auth.uid())
         or public.is_admin());

-- subscribers: anyone can sign up; nobody can read the list from the browser
create policy subscribers_insert on public.subscribers for insert
  with check (confirmed = false and unsubscribed = false);

-- apply_clicks: anyone can log a click; only admins read
create policy clicks_insert on public.apply_clicks for insert
  with check (user_id is null or user_id = auth.uid());
create policy clicks_admin_read on public.apply_clicks for select using (public.is_admin());

-- ingest_runs: admins read; only the service role writes
create policy runs_admin_read on public.ingest_runs for select using (public.is_admin());

-- Confirm / unsubscribe by token without exposing the table
create or replace function public.confirm_subscription(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.subscribers set confirmed = true where confirm_token = p_token and not unsubscribed;
  return found;
end $$;

create or replace function public.unsubscribe(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.subscribers set unsubscribed = true where confirm_token = p_token;
  return found;
end $$;

grant execute on function public.confirm_subscription(uuid) to anon, authenticated;
grant execute on function public.unsubscribe(uuid)          to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private resumes bucket. Path = <job_id>/<random>.pdf
-- Applicants can upload; only the job's poster can read.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy resumes_upload on storage.objects for insert
  with check (bucket_id = 'resumes'
              and exists (select 1 from public.jobs j
                          where j.id::text = (storage.foldername(name))[1]
                            and j.status = 'live' and j.source = 'direct'));

create policy resumes_read_by_poster on storage.objects for select to authenticated
  using (bucket_id = 'resumes'
         and exists (select 1 from public.jobs j
                     where j.id::text = (storage.foldername(name))[1]
                       and (j.posted_by = auth.uid() or public.is_admin())));

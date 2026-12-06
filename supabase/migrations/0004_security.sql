-- DevGTM Jobs: security hardening
-- Principle: the public anon key can READ public data and nothing else.
-- Every anonymous write (apply, subscribe, report, apply-click) goes through a Server Action that checks
-- Cloudflare Turnstile, validates with zod, rate-limits by hashed IP, then writes with a server-only client.

-- 1. Remove direct anonymous writes. (The server-only client bypasses RLS; signed-in users keep their own RLS paths.)
drop policy if exists applications_insert on public.applications;
drop policy if exists subscribers_insert  on public.subscribers;
drop policy if exists clicks_insert       on public.apply_clicks;
drop policy if exists reports_insert      on public.job_reports;
drop policy if exists resumes_upload      on storage.objects;

revoke insert, update, delete on public.applications, public.subscribers, public.apply_clicks,
       public.job_reports, public.ingest_runs, public.alert_sends, public.email_suppression from anon, authenticated;

-- 2. Rate limiting in the database (keys are salted SHA-256 hashes of IP + action; raw IPs are never stored)
create table public.rate_limit_events (
  key  text not null,
  at   timestamptz not null default now()
);
create index rate_limit_events_key_at on public.rate_limit_events (key, at desc);
alter table public.rate_limit_events enable row level security;   -- no policies: server only

-- Returns true if allowed (and records the hit), false if over the limit.
create or replace function public.check_rate_limit(p_key text, p_max int, p_window interval)
returns boolean language plpgsql security definer set search_path = public as $$
declare hits int;
begin
  select count(*) into hits from public.rate_limit_events where key = p_key and at > now() - p_window;
  if hits >= p_max then return false; end if;
  insert into public.rate_limit_events (key) values (p_key);
  return true;
end $$;
revoke execute on function public.check_rate_limit(text, int, interval) from public, anon, authenticated;

-- 3. Admin audit trail: every approve / reject / opt-out is recorded
create table public.admin_actions (
  id          bigserial primary key,
  admin_id    uuid not null references auth.users(id),
  action      text not null check (action in ('approve_job','reject_job','close_job','opt_out_company','resolve_report')),
  target_id   text not null,
  note        text,
  created_at  timestamptz not null default now()
);
alter table public.admin_actions enable row level security;
create policy admin_actions_read   on public.admin_actions for select using (public.is_admin());
create policy admin_actions_insert on public.admin_actions for insert to authenticated
  with check (public.is_admin() and admin_id = auth.uid());

-- 4. Data retention: applicant data and old rate-limit rows are deleted on a schedule (called by the daily job)
create or replace function public.purge_old_data()
returns jsonb language plpgsql security definer set search_path = public as $$
declare apps int; hits int;
begin
  delete from public.applications where created_at < now() - interval '180 days';
  get diagnostics apps = row_count;
  delete from public.rate_limit_events where at < now() - interval '2 days';
  get diagnostics hits = row_count;
  return jsonb_build_object('applications_deleted', apps, 'rate_limit_rows_deleted', hits);
end $$;
revoke execute on function public.purge_old_data() from public, anon, authenticated;

-- 5. Employers can no longer set an arbitrary logo URL (no third-party image injection); logos come from the domain.
create or replace function public.guard_company_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.slug := old.slug; new.domain := old.domain; new.ats := old.ats; new.ats_slug := old.ats_slug;
  new.devtool_verified := old.devtool_verified; new.created_by := old.created_by;
  new.opted_out := old.opted_out; new.opted_out_at := old.opted_out_at;
  new.logo_url := old.logo_url; new.github_stars := old.github_stars;
  return new;
end $$;

-- 6. Text length caps on employer-written fields (defense in depth behind zod)
alter table public.jobs
  add constraint jobs_title_len check (length(title) between 3 and 140),
  add constraint jobs_desc_len  check (description_html is null or length(description_html) <= 30000),
  add constraint jobs_apply_url_https check (apply_url is null or apply_url ~ '^https://');
alter table public.companies
  add constraint companies_name_len check (length(name) between 1 and 100),
  add constraint companies_one_liner_len check (one_liner is null or length(one_liner) <= 160),
  add constraint companies_domain_fmt check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$');

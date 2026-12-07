-- DevGTM Jobs: saved searches (no email). A signed-in user keeps up to 20 named searches (the feed filters + sort) and sees
-- "N new since you last looked" under /me/applications. Own rows only, enforced by RLS. `params` holds the same keys as the feed
-- URL, validated again on read by the feed's own parser; it is never run as SQL or as a raw query string.
-- Additive. DEPLOY ORDER: apply BEFORE the app deploy.

create table public.saved_searches (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 60),
  params         jsonb not null check (jsonb_typeof(params) = 'object' and octet_length(params::text) <= 2000),
  created_at     timestamptz not null default now(),
  last_viewed_at timestamptz not null default now()
);
create index saved_searches_user_idx on public.saved_searches (user_id);

alter table public.saved_searches enable row level security;
-- (select auth.uid()) is evaluated once per statement, not once per row (Supabase Performance Advisor: auth_rls_initplan).
create policy saved_searches_select on public.saved_searches for select to authenticated using (user_id = (select auth.uid()));
create policy saved_searches_insert on public.saved_searches for insert to authenticated with check (user_id = (select auth.uid()));
create policy saved_searches_update on public.saved_searches for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy saved_searches_delete on public.saved_searches for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.saved_searches from anon;
grant select, insert, update, delete on public.saved_searches to authenticated;

-- At most 20 per user, decided by the database (the app checks too, to show a friendly message).
create or replace function public.saved_searches_limit() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text)); -- parallel inserts for one user queue up, so the count is exact
  if (select count(*) from public.saved_searches where user_id = new.user_id) >= 20 then
    raise exception 'saved search limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger saved_searches_limit_trg before insert on public.saved_searches
  for each row execute function public.saved_searches_limit();

-- ---------------------------------------------------------------------------
-- Supabase Advisor fixes (found by scanning our own migrations; same rules, no behaviour change).
-- ---------------------------------------------------------------------------

-- Security Advisor "function_search_path_mutable": pin the search path of the one function that still had none
-- (is_free_email_domain was pinned in 0007).
alter function public.job_dedupe_key(uuid, text, text) set search_path = public;

-- Performance Advisor "auth_rls_initplan": wrap auth.uid() / is_admin() in (select ...) so Postgres evaluates them once per
-- statement instead of once per row. The conditions are otherwise identical to the ones they replace.
alter policy profiles_self_read on public.profiles using (id = (select auth.uid()) or (select public.is_admin()));
alter policy profiles_self_update on public.profiles using (id = (select auth.uid())) with check (id = (select auth.uid()) and role = 'member');
alter policy companies_insert on public.companies with check (created_by = (select auth.uid()) and ats = 'direct' and devtool_verified = false);
alter policy companies_update on public.companies using (created_by = (select auth.uid()) or public.poster_owns_domain(id) or (select public.is_admin()));
alter policy companies_read on public.companies using (not opted_out or (select public.is_admin()));
alter policy jobs_read on public.jobs using ((status = 'live' and public.company_listed(company_id)) or posted_by = (select auth.uid()) or (select public.is_admin()));
alter policy jobs_insert on public.jobs with check (source = 'direct' and (public.poster_owns_domain(company_id) or exists (select 1 from public.companies c where c.id = company_id and c.created_by = (select auth.uid())) or (select public.is_admin())));
alter policy jobs_update on public.jobs using (posted_by = (select auth.uid()) or (select public.is_admin())) with check ((posted_by = (select auth.uid()) and source = 'direct') or (select public.is_admin()));
alter policy jobs_delete on public.jobs using (posted_by = (select auth.uid()) or (select public.is_admin()));
alter policy resumes_read_by_poster on storage.objects using (bucket_id = 'resumes' and exists (select 1 from public.jobs j where j.id::text = (storage.foldername(name))[1] and (j.posted_by = (select auth.uid()) or (select public.is_admin()))));
alter policy saved_all on public.saved_jobs using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy applications_read on public.applications using (applicant_user_id = (select auth.uid()) or exists (select 1 from public.jobs j where j.id = job_id and j.posted_by = (select auth.uid())) or (select public.is_admin()));
alter policy clicks_admin_read on public.apply_clicks using ((select public.is_admin()));
alter policy runs_admin_read on public.ingest_runs using ((select public.is_admin()));
alter policy reports_admin_read on public.job_reports using ((select public.is_admin()));
alter policy admin_actions_read on public.admin_actions using ((select public.is_admin()));
alter policy admin_actions_insert on public.admin_actions with check ((select public.is_admin()) and admin_id = (select auth.uid()));

-- Performance Advisor "unindexed_foreign_keys": index the columns our policies and queries join on.
create index if not exists jobs_posted_by_idx           on public.jobs (posted_by);
create index if not exists companies_created_by_idx     on public.companies (created_by);
create index if not exists saved_jobs_job_idx           on public.saved_jobs (job_id);
create index if not exists applications_job_idx         on public.applications (job_id);
create index if not exists applications_applicant_idx   on public.applications (applicant_user_id);
create index if not exists apply_clicks_job_idx         on public.apply_clicks (job_id);
create index if not exists apply_clicks_user_idx        on public.apply_clicks (user_id);

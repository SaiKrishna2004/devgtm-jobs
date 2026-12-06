-- DevGTM Jobs: suppression and dedupe rules ("never twice")
-- Same idea as a GTM suppression registry: one person, one company, one job, one email, only once.

-- 1. One application per person per job (direct posts). Case-insensitive email.
create unique index applications_one_per_person
  on public.applications (job_id, lower(email));

-- 2. Companies can opt out of being listed. Ingest skips them, their jobs disappear.
alter table public.companies
  add column opted_out boolean not null default false,
  add column opted_out_at timestamptz;

drop policy if exists companies_read on public.companies;
create policy companies_read on public.companies for select using (not opted_out or public.is_admin());

-- security definer: the check must see opted-out companies even though the public can't.
create or replace function public.company_listed(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not coalesce((select opted_out from public.companies where id = p_company), true);
$$;

drop policy if exists jobs_read on public.jobs;
create policy jobs_read on public.jobs for select
  using ((status = 'live' and public.company_listed(company_id))
         or posted_by = auth.uid() or public.is_admin());

-- 3. Duplicate jobs: the same role posted several times (per city, or re-posted) shows once.
--    dedupe_key = company + normalized title + workplace. The UI shows one row per key and lists the
--    other locations under it. A role that closes and reopens within 30 days keeps its first_seen_at,
--    so it is not falsely marked "new" (handled in ingest).
alter table public.jobs add column dedupe_key text
  generated always as (company_id::text || ':' ||
                       trim(regexp_replace(lower(title), '[^a-z0-9]+', ' ', 'g')) || ':' || workplace) stored;
create index jobs_dedupe_idx on public.jobs (dedupe_key) where status = 'live';

-- A direct post that duplicates a live ATS job from the same company is held for review.
-- (Generated columns are not filled yet inside a BEFORE trigger, so the key is computed here too.)
create or replace function public.job_dedupe_key(p_company uuid, p_title text, p_workplace text)
returns text language sql immutable as $$
  select p_company::text || ':' || trim(regexp_replace(lower(p_title), '[^a-z0-9]+', ' ', 'g')) || ':' || p_workplace;
$$;

create or replace function public.hold_duplicate_direct_post()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'direct' and new.status = 'live' and exists (
       select 1 from public.jobs j
       where j.dedupe_key = public.job_dedupe_key(new.company_id, new.title, new.workplace)
         and j.status = 'live') then
    new.status := 'pending';
  end if;
  return new;
end $$;
-- Runs after jobs_guard_direct (triggers fire in name order: "jobs_guard..." < "jobs_hold...").
create trigger jobs_hold_duplicates
  before insert on public.jobs
  for each row execute function public.hold_duplicate_direct_post();

-- 4. Email suppression: never send the same job to the same person twice; honor unsubscribes,
--    bounces and spam complaints forever.
create table public.alert_sends (
  subscriber_id  uuid not null references public.subscribers(id) on delete cascade,
  job_id         uuid not null references public.jobs(id) on delete cascade,
  sent_at        timestamptz not null default now(),
  primary key (subscriber_id, job_id)
);
alter table public.alert_sends enable row level security;   -- service role only

create table public.email_suppression (
  email       text primary key,              -- stored lower-case
  reason      text not null check (reason in ('unsubscribed','bounced','complained','manual')),
  created_at  timestamptz not null default now()
);
alter table public.email_suppression enable row level security;   -- service role only

create or replace function public.unsubscribe(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  update public.subscribers set unsubscribed = true where confirm_token = p_token returning email into v_email;
  if v_email is null then return false; end if;
  insert into public.email_suppression (email, reason) values (lower(v_email), 'unsubscribed')
  on conflict (email) do nothing;
  return true;
end $$;

-- Re-subscribing with a suppressed email is refused (they must confirm again via a fresh signup flow later).
create or replace function public.block_suppressed_signup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.email_suppression where email = lower(new.email)) then
    raise exception 'This email has unsubscribed';
  end if;
  new.email := lower(new.email);
  return new;
end $$;
create trigger subscribers_block_suppressed
  before insert on public.subscribers
  for each row execute function public.block_suppressed_signup();

-- 5. Abuse caps for employers: at most 10 direct posts per account per day.
create or replace function public.cap_direct_posts()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'direct' and auth.uid() is not null and not public.is_admin() and
     (select count(*) from public.jobs where posted_by = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Daily posting limit reached';
  end if;
  return new;
end $$;
create trigger jobs_cap_posts
  before insert on public.jobs
  for each row execute function public.cap_direct_posts();

-- Opt-out is decided by an admin (on the company's request), never by a signed-in user.
create or replace function public.guard_company_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.slug := old.slug; new.domain := old.domain; new.ats := old.ats; new.ats_slug := old.ats_slug;
  new.devtool_verified := old.devtool_verified; new.created_by := old.created_by;
  new.opted_out := old.opted_out; new.opted_out_at := old.opted_out_at;
  return new;
end $$;

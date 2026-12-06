-- DevGTM Jobs: reopening a closed direct role. The DATABASE decides where it lands, never the browser.
--   - It goes back to 'live' only if it was live before, the poster's email still proves the company domain,
--     and no other live job duplicates it (same rule as a fresh post).
--   - Otherwise it goes to 'pending' (the review queue). A role that never went live can never reopen as live.
--   - Rejected roles stay rejected (only an admin can change that).
-- The app asks for 'pending' on reopen; the trigger upgrades it to 'live' when allowed.

-- 1. Remember that a job was ever live (needed to tell "reopen" from "first publish").
alter table public.jobs add column first_live_at timestamptz;
-- Existing direct jobs: unknown history, so they stay NULL (a closed one reopens to review, the safe side).
-- Ingested jobs are always public, so they count as having been live.
update public.jobs set first_live_at = coalesce(first_seen_at, now()) where source <> 'direct' or status = 'live';

create or replace function public.stamp_first_live()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'live' and new.first_live_at is null then new.first_live_at := now(); end if;
  return new;
end $$;
create trigger jobs_stamp_first_live
  before insert or update on public.jobs
  for each row execute function public.stamp_first_live();   -- fires after jobs_hold_duplicates ("jobs_h" < "jobs_s")

-- 2. Reopen decision inside the existing direct-job guard.
create or replace function public.guard_direct_jobs()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;                         -- ingest (service role) and admin SQL pass through
  end if;
  if tg_op = 'UPDATE' then
    if public.is_admin() or old.source <> 'direct' then return new; end if;
    -- Decide on the OLD row. Testing new.source let a poster PATCH source='greenhouse' and skip every rule below.
    new.source := old.source;
  elsif new.source <> 'direct' then
    return new;                         -- (the insert policy only lets users insert source = 'direct')
  end if;
  if tg_op = 'INSERT' then
    new.first_live_at := null;          -- only the stamp trigger may set it
    new.posted_by   := auth.uid();
    new.external_id := gen_random_uuid()::text;
    new.apply_url   := null;            -- direct posts are applied to in-app
    new.status      := case when public.poster_owns_domain(new.company_id) then 'live' else 'pending' end;
  else                                  -- UPDATE
    new.posted_by  := old.posted_by;    -- cannot hand a job to someone else
    new.company_id := old.company_id;
    new.first_live_at := old.first_live_at;
    if old.status = 'rejected' then
      new.status := 'rejected';         -- only an admin can undo a rejection
    elsif old.status = 'closed' and new.status in ('live', 'pending') then
      -- Reopen: decided here, whatever the client asked for.
      new.status := case
        when old.first_live_at is not null
             and public.poster_owns_domain(new.company_id)
             and not exists (select 1 from public.jobs j
                             where j.id <> new.id and j.status = 'live'
                               and j.dedupe_key = public.job_dedupe_key(new.company_id, new.title, new.workplace))
        then 'live' else 'pending' end;
      new.closed_at := null;
    elsif new.status = 'live' and old.status <> 'live' and not public.poster_owns_domain(new.company_id) then
      raise exception 'Only a verified company email can publish this job';
    elsif new.status = 'live' and old.status = 'pending' then
      new.status := old.status;         -- a pending role is published by an admin (or at post time), not by its poster
    end if;
    if new.status = 'rejected' then new.status := old.status; end if;
  end if;
  return new;
end $$;

-- 3. Housekeeping from the queue (item 10): pin the search_path of the free-mail helper (Security Advisor).
alter function public.is_free_email_domain(text) set search_path = '';

-- 4. Belt and braces: a poster's update must leave the row a direct post (the trigger above also forces it).
drop policy if exists jobs_update on public.jobs;
create policy jobs_update on public.jobs for update to authenticated
  using (posted_by = auth.uid() or public.is_admin())
  with check ((posted_by = auth.uid() and source = 'direct') or public.is_admin());

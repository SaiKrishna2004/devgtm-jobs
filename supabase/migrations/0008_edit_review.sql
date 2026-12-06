-- DevGTM Jobs: an edit is treated like a new post.
-- Before this, a poster could edit the title or description of a LIVE role with no check, and could even turn it into
-- a duplicate of another live role (the duplicate hold only ran on INSERT).
-- Now, when a live role's content changes (title, role family, description, location, workplace, salary):
--   - if the poster's email still proves the company domain, it stays live (with the duplicate hold: a change that
--     makes it a twin of another live role sends it to review), otherwise
--   - it goes back to 'pending' (review queue).
-- The decision lives here, in the guard trigger; the app only reports what happened.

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
    elsif old.status = 'live' and new.status = 'live'
          and (new.title, new.role_family, new.description_html, new.location, new.workplace,
               new.salary_min, new.salary_max, new.salary_currency, new.salary_period)
              is distinct from
              (old.title, old.role_family, old.description_html, old.location, old.workplace,
               old.salary_min, old.salary_max, old.salary_currency, old.salary_period) then
      -- Edit of a live role = a new post.
      if not public.poster_owns_domain(new.company_id)
         or exists (select 1 from public.jobs j
                    where j.id <> new.id and j.status = 'live'
                      and j.dedupe_key = public.job_dedupe_key(new.company_id, new.title, new.workplace)) then
        new.status := 'pending';
      end if;
    end if;
    if new.status = 'rejected' then new.status := old.status; end if;
  end if;
  return new;
end $$;

-- 2. A direct role that never went live must not be visible to the public after it is closed (found while auditing
--    the e2e test data): the closed-job stub now only serves roles that were live at some point.
create or replace function public.closed_job_stub(p_id uuid)
returns table (id uuid, title text, role_family text, company_id uuid, company_name text, company_slug text)
language sql stable security definer set search_path = public as $$
  select j.id, j.title, j.role_family, c.id, c.name, c.slug
  from public.jobs j join public.companies c on c.id = j.company_id
  where j.id = p_id and j.status = 'closed' and not c.opted_out
    and (j.source <> 'direct' or j.first_live_at is not null);
$$;

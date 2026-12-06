-- DevGTM Jobs: the admin console (review queue, reports, companies, audit log).
-- Principle: the UI is not the guard. Every admin action is ONE security definer function that (1) checks is_admin()
-- in the database, (2) makes the change and (3) writes the admin_actions row, all in the same transaction.
-- Non-admins get an error; anon cannot even execute them.

-- 1. Columns
alter table public.jobs
  add column rejection_reason text check (rejection_reason is null or length(rejection_reason) between 1 and 300);

alter table public.job_reports
  add column resolved_at timestamptz,
  add column resolved_by uuid references auth.users(id),
  add column resolution text check (resolution in ('dismissed', 'job_closed'));

alter table public.admin_actions drop constraint if exists admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check
  check (action in ('approve_job','reject_job','close_job','opt_out_company','opt_in_company','resolve_report'));

-- 2. Posters cannot touch the rejection reason (only the admin functions below set it).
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
    new.rejection_reason := null;       -- only an admin can reject
    new.posted_by   := auth.uid();
    new.external_id := gen_random_uuid()::text;
    new.apply_url   := null;            -- direct posts are applied to in-app
    new.status      := case when public.poster_owns_domain(new.company_id) then 'live' else 'pending' end;
  else                                  -- UPDATE
    new.posted_by  := old.posted_by;    -- cannot hand a job to someone else
    new.company_id := old.company_id;
    new.first_live_at := old.first_live_at;
    new.rejection_reason := old.rejection_reason;
    if old.status = 'rejected' then
      new.status := 'rejected';         -- only an admin can undo a rejection
    elsif old.status = 'closed' and new.status in ('live', 'pending') then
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

-- 3. Admin functions. Each one starts with the same gate.
create or replace function public.admin_pending_count()
returns integer language sql stable security definer set search_path = public as $$
  select case when public.is_admin()
              then (select count(*)::int from public.jobs where source = 'direct' and status = 'pending')
              else 0 end;
$$;

create or replace function public.admin_review_queue()
returns table (
  id uuid, title text, role_family text, location text, workplace text,
  salary_min integer, salary_max integer, salary_currency text, salary_period text,
  description_html text, created_at timestamptz,
  company_id uuid, company_name text, company_domain text,
  poster_email text, free_mail boolean, domain_match boolean, duplicate_live boolean
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select j.id, j.title, j.role_family, j.location, j.workplace,
           j.salary_min, j.salary_max, j.salary_currency, j.salary_period,
           j.description_html, j.created_at,
           c.id, c.name, c.domain,
           u.email::text,
           public.is_free_email_domain(split_part(u.email, '@', 2)),
           (not public.is_free_email_domain(split_part(u.email, '@', 2))
            and (lower(split_part(u.email, '@', 2)) = lower(c.domain)
                 or lower(split_part(u.email, '@', 2)) like '%.' || lower(c.domain))),
           exists (select 1 from public.jobs t
                   where t.id <> j.id and t.status = 'live'
                     and t.dedupe_key = public.job_dedupe_key(j.company_id, j.title, j.workplace))
    from public.jobs j
    join public.companies c on c.id = j.company_id
    left join auth.users u on u.id = j.posted_by
    where j.source = 'direct' and j.status = 'pending'
    order by j.created_at asc;
end $$;

create or replace function public.admin_approve_job(p_job uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.jobs set status = 'live', rejection_reason = null
   where id = p_job and source = 'direct' and status = 'pending';
  if not found then raise exception 'This role is not waiting for review'; end if;
  insert into public.admin_actions (admin_id, action, target_id) values (auth.uid(), 'approve_job', p_job::text);
end $$;

create or replace function public.admin_reject_job(p_job uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_reason is null or length(v_reason) > 300 then raise exception 'A reason of 1 to 300 characters is required'; end if;
  update public.jobs set status = 'rejected', rejection_reason = v_reason
   where id = p_job and source = 'direct' and status = 'pending';
  if not found then raise exception 'This role is not waiting for review'; end if;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'reject_job', p_job::text, v_reason);
end $$;

-- Close a job because of a report, or dismiss the report. Resolves every open report for that job.
create or replace function public.admin_resolve_report(p_report bigint, p_close_job boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_job uuid;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select job_id into v_job from public.job_reports where id = p_report and resolved_at is null;
  if v_job is null then raise exception 'This report is already resolved'; end if;
  if p_close_job then
    update public.jobs set status = 'closed', closed_at = now() where id = v_job and status in ('live', 'pending');
    if found then   -- only log a closure that happened
      insert into public.admin_actions (admin_id, action, target_id, note)
        values (auth.uid(), 'close_job', v_job::text, 'closed from report #' || p_report);
    end if;
    update public.job_reports set resolved_at = now(), resolved_by = auth.uid(), resolution = 'job_closed'
     where job_id = v_job and resolved_at is null;
  else
    update public.job_reports set resolved_at = now(), resolved_by = auth.uid(), resolution = 'dismissed'
     where id = p_report;
  end if;
  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'resolve_report', p_report::text, case when p_close_job then 'job closed' else 'dismissed' end);
end $$;

create or replace function public.admin_set_company_opt_out(p_company uuid, p_out boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.companies set opted_out = p_out, opted_out_at = case when p_out then now() else null end where id = p_company;
  if not found then raise exception 'Company not found'; end if;
  insert into public.admin_actions (admin_id, action, target_id)
    values (auth.uid(), case when p_out then 'opt_out_company' else 'opt_in_company' end, p_company::text);
end $$;

create or replace function public.admin_audit_log(p_limit integer default 100)
returns table (id bigint, created_at timestamptz, admin_email text, action text, target_id text, target_label text, note text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select a.id, a.created_at, u.email::text, a.action, a.target_id,
           case when a.action in ('approve_job', 'reject_job', 'close_job')
                  then (select j.title from public.jobs j where j.id::text = a.target_id)
                when a.action in ('opt_out_company', 'opt_in_company')
                  then (select c.name from public.companies c where c.id::text = a.target_id)
           end,
           a.note
    from public.admin_actions a left join auth.users u on u.id = a.admin_id
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 100);
end $$;

-- 4. Only signed-in users can call them (and each one re-checks is_admin()). Supabase grants execute to anon by default.
revoke all on function public.admin_pending_count() from public, anon;
revoke all on function public.admin_review_queue() from public, anon;
revoke all on function public.admin_approve_job(uuid) from public, anon;
revoke all on function public.admin_reject_job(uuid, text) from public, anon;
revoke all on function public.admin_resolve_report(bigint, boolean) from public, anon;
revoke all on function public.admin_set_company_opt_out(uuid, boolean) from public, anon;
revoke all on function public.admin_audit_log(integer) from public, anon;
grant execute on function public.admin_pending_count() to authenticated;
grant execute on function public.admin_review_queue() to authenticated;
grant execute on function public.admin_approve_job(uuid) to authenticated;
grant execute on function public.admin_reject_job(uuid, text) to authenticated;
grant execute on function public.admin_resolve_report(bigint, boolean) to authenticated;
grant execute on function public.admin_set_company_opt_out(uuid, boolean) to authenticated;
grant execute on function public.admin_audit_log(integer) to authenticated;

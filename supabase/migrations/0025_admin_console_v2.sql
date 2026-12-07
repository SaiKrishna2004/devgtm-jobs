-- 0025: admin console v2 (FIX_QUEUE 39): overview numbers, review queue with poster history and bulk actions, a jobs tab with admin close/reopen,
-- a users tab with admin role and suspension, a blocklist on the existing suppression table, and a server-side log of Reo banner clicks.
-- Same principle as 0009: the UI is not the guard. Every admin_* function is security definer, starts with is_admin(), makes the change and writes
-- the audit row in the same transaction. Non-admins get an error; anon cannot execute them.
-- Enforcement that must hold even if someone skips our server code and calls Supabase directly (suspension, admin-closed jobs, the blocklist)
-- is in triggers, not in the app.
-- DEPLOY ORDER: apply BEFORE the app deploy (the admin pages call these functions and the account menu reads profiles.suspended_at).

-- ---------------------------------------------------------------------------------------------------------------------------
-- 1. Columns and tables
-- ---------------------------------------------------------------------------------------------------------------------------
alter table public.profiles
  add column suspended_at     timestamptz,
  add column suspended_reason text check (suspended_reason is null or char_length(suspended_reason) between 1 and 300),
  add column suspended_by     uuid references auth.users(id) on delete set null;

alter table public.jobs
  add column closed_by_admin     boolean not null default false,
  add column admin_closed_reason text check (admin_closed_reason is null or char_length(admin_closed_reason) between 1 and 300);

-- Reo banner clicks, one row per click, written by the server only (the /go/reo route) after a rate-limit check.
create table public.banner_clicks (
  id         bigserial primary key,
  placement  text not null check (placement in ('header', 'inline', 'tracker', 'about')),
  created_at timestamptz not null default now()
);
alter table public.banner_clicks enable row level security;
create policy banner_clicks_admin_read on public.banner_clicks for select to authenticated using ((select public.is_admin()));
revoke all on public.banner_clicks from anon, authenticated;
grant select on public.banner_clicks to authenticated;
create index banner_clicks_created_idx on public.banner_clicks (created_at);

-- The blocklist lives in the suppression table (it already means "never email this address"). New reason 'blocked' = also cannot sign up or post.
-- An address is stored lower-case; a whole domain is stored as '@domain.com'.
alter table public.email_suppression drop constraint if exists email_suppression_reason_check;
alter table public.email_suppression add constraint email_suppression_reason_check
  check (reason in ('unsubscribed', 'bounced', 'complained', 'manual', 'blocked'));
alter table public.email_suppression
  add column note       text check (note is null or char_length(note) <= 300),
  add column created_by uuid references auth.users(id) on delete set null;

alter table public.admin_actions drop constraint if exists admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check
  check (action in ('approve_job', 'reject_job', 'close_job', 'reopen_job', 'opt_out_company', 'opt_in_company', 'resolve_report',
                    'set_application_status', 'make_admin', 'remove_admin', 'suspend_user', 'unsuspend_user', 'block_email', 'unblock_email'));

-- ---------------------------------------------------------------------------------------------------------------------------
-- 2. Enforcement in the database
-- ---------------------------------------------------------------------------------------------------------------------------
-- 2a. A profile's role and suspension can only change through the admin functions below. Those run as the function owner, so current_user
--     is not 'authenticated'; a direct API update by the user (or by an admin, on purpose) runs as 'authenticated' and is refused.
create or replace function public.guard_profile_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.id is distinct from old.id or new.created_at is distinct from old.created_at then raise exception 'profile identity cannot be changed'; end if;
    if current_user in ('authenticated', 'anon') then
      if new.role is distinct from old.role then raise exception 'role cannot be changed'; end if;
      if (new.suspended_at, new.suspended_reason, new.suspended_by) is distinct from (old.suspended_at, old.suspended_reason, old.suspended_by) then
        raise exception 'suspension cannot be changed';
      end if;
    end if;
  end if;
  return new;
end $$;

-- 2b. A suspended user cannot post or edit roles, apply, save jobs or save searches. One trigger function, four tables. The user is the
--     signed-in caller, or for an application sent through our server (service role) the applicant recorded on the row.
create or replace function public.enforce_not_suspended() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if tg_table_name = 'applications' then uid := new.applicant_user_id;
  elsif tg_table_name = 'jobs' then uid := auth.uid();
  else uid := new.user_id; end if;
  if uid is not null and exists (select 1 from public.profiles p where p.id = uid and p.suspended_at is not null) then
    raise exception 'Your account is suspended' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.enforce_not_suspended() from public, anon, authenticated;
create trigger jobs_a_suspended before insert or update on public.jobs for each row execute function public.enforce_not_suspended();
create trigger applications_suspended before insert on public.applications for each row execute function public.enforce_not_suspended();
create trigger saved_jobs_suspended before insert or update on public.saved_jobs for each row execute function public.enforce_not_suspended();
create trigger saved_searches_suspended before insert or update on public.saved_searches for each row execute function public.enforce_not_suspended();

-- 2c. The blocklist: is this address (or its domain) blocked?
create or replace function public.is_email_blocked(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_email is not null and exists (
    select 1 from public.email_suppression s
     where s.reason = 'blocked'
       and (s.email = lower(p_email) or s.email = '@' || lower(split_part(p_email, '@', 2))));
$$;
revoke all on function public.is_email_blocked(text) from public, anon, authenticated;

create or replace function public.block_blocked_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_email_blocked(new.email) then raise exception 'This email address cannot be used to sign up'; end if;
  return new;
end $$;
revoke all on function public.block_blocked_signup() from public, anon, authenticated;
create trigger auth_users_block_blocked before insert on auth.users for each row execute function public.block_blocked_signup();

-- A blocked address that already has an account cannot post (the account itself is not deleted; suspend it if that is wanted).
create or replace function public.block_blocked_poster() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  if auth.uid() is not null then
    select u.email into v_email from auth.users u where u.id = auth.uid();
    if public.is_email_blocked(v_email) then raise exception 'This account cannot post roles' using errcode = '42501'; end if;
  end if;
  return new;
end $$;
revoke all on function public.block_blocked_poster() from public, anon, authenticated;
create trigger jobs_a_blocked before insert or update on public.jobs for each row execute function public.block_blocked_poster();

-- 2d. A job an admin closed stays closed: the ingest (service role, no user) cannot reopen it when the company still lists it, and neither
--     can its poster. Only admin_reopen_job can (it runs as the function owner with an admin session). Fires last, after the other job triggers.
create or replace function public.keep_admin_closed() returns trigger
language plpgsql set search_path = public as $$
declare via_admin_function boolean := auth.uid() is not null and current_user not in ('authenticated', 'anon') and public.is_admin()
                                       and coalesce(current_setting('app.admin_job_action', true), '') = '1';   -- set only inside admin_close_job / admin_reopen_job
begin
  if tg_op = 'INSERT' then
    new.closed_by_admin := false; new.admin_closed_reason := null;
    return new;
  end if;
  if not via_admin_function then
    if old.closed_by_admin then
      new.status := old.status; new.closed_at := old.closed_at;
      new.closed_by_admin := true; new.admin_closed_reason := old.admin_closed_reason;
    else
      new.closed_by_admin := false; new.admin_closed_reason := null;   -- nobody else sets the flag
    end if;
  end if;
  return new;
end $$;
revoke all on function public.keep_admin_closed() from public, anon, authenticated;
create trigger jobs_z_admin_closed before insert or update on public.jobs for each row execute function public.keep_admin_closed();

-- ---------------------------------------------------------------------------------------------------------------------------
-- 3. Admin functions
-- ---------------------------------------------------------------------------------------------------------------------------
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select jsonb_build_object(
    'live_roles',      (select count(distinct coalesce(j.card_key, j.dedupe_key)) from public.jobs j join public.companies c on c.id = j.company_id where j.status = 'live' and not c.opted_out),
    'new_today',       (select count(distinct coalesce(j.card_key, j.dedupe_key)) from public.jobs j join public.companies c on c.id = j.company_id where j.status = 'live' and not c.opted_out and j.first_seen_at >= now() - interval '1 day'),
    'new_week',        (select count(distinct coalesce(j.card_key, j.dedupe_key)) from public.jobs j join public.companies c on c.id = j.company_id where j.status = 'live' and not c.opted_out and j.first_seen_at >= now() - interval '7 days'),
    'pending',         (select count(*) from public.jobs where source = 'direct' and status = 'pending'),
    'pending_oldest',  (select min(created_at) from public.jobs where source = 'direct' and status = 'pending'),
    'open_reports',    (select count(*) from public.job_reports where resolved_at is null),
    'applications_week', (select count(*) from public.applications where created_at >= now() - interval '7 days'),
    'apply_clicks_week', (select count(*) from public.apply_clicks where created_at >= now() - interval '7 days'),
    'signups_week',    (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'suspended_users', (select count(*) from public.profiles where suspended_at is not null),
    'failing_boards',  (select count(*) from public.board_state where consecutive_failures >= 3),
    'last_ingest',     (select jsonb_build_object('id', i.id, 'started_at', i.started_at, 'finished_at', i.finished_at,
                                                  'errors', case when jsonb_typeof(i.errors) = 'array' then jsonb_array_length(i.errors) else 0 end)
                          from public.ingest_runs i order by i.id desc limit 1),
    'banner_clicks',   (select coalesce(jsonb_object_agg(p.placement, jsonb_build_object(
                                 'week', (select count(*) from public.banner_clicks b where b.placement = p.placement and b.created_at >= now() - interval '7 days'),
                                 'total', (select count(*) from public.banner_clicks b where b.placement = p.placement))), '{}'::jsonb)
                          from (values ('header'), ('inline'), ('tracker'), ('about')) p(placement))
  ) into r;
  return r;
end $$;

-- The review queue with the poster's history beside each item.
create or replace function public.admin_review_queue_v2()
returns table (
  id uuid, title text, role_family text, location text, workplace text,
  salary_min integer, salary_max integer, salary_currency text, salary_period text,
  description_html text, created_at timestamptz,
  company_id uuid, company_name text, company_domain text,
  poster_id uuid, poster_email text, free_mail boolean, domain_match boolean, duplicate_live boolean,
  poster_posts integer, poster_live integer, poster_rejected integer, poster_closed integer, poster_signed_up timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select j.id, j.title, j.role_family, j.location, j.workplace,
           j.salary_min, j.salary_max, j.salary_currency, j.salary_period,
           j.description_html, j.created_at,
           c.id, c.name, c.domain,
           j.posted_by, u.email::text,
           public.is_free_email_domain(split_part(u.email, '@', 2)),
           (not public.is_free_email_domain(split_part(u.email, '@', 2))
            and (lower(split_part(u.email, '@', 2)) = lower(c.domain)
                 or lower(split_part(u.email, '@', 2)) like '%.' || lower(c.domain))),
           exists (select 1 from public.jobs t
                   where t.id <> j.id and t.status = 'live'
                     and t.dedupe_key = public.job_dedupe_key(j.company_id, j.title, j.workplace)),
           (select count(*)::int from public.jobs h where h.posted_by = j.posted_by and h.source = 'direct' and h.id <> j.id),
           (select count(*)::int from public.jobs h where h.posted_by = j.posted_by and h.source = 'direct' and h.id <> j.id and h.status = 'live'),
           (select count(*)::int from public.jobs h where h.posted_by = j.posted_by and h.source = 'direct' and h.id <> j.id and h.status = 'rejected'),
           (select count(*)::int from public.jobs h where h.posted_by = j.posted_by and h.source = 'direct' and h.id <> j.id and h.status = 'closed'),
           (select p.created_at from public.profiles p where p.id = j.posted_by)
    from public.jobs j
    join public.companies c on c.id = j.company_id
    left join auth.users u on u.id = j.posted_by
    where j.source = 'direct' and j.status = 'pending'
    order by j.created_at asc;
end $$;

-- Approving refuses a poster who is suspended or blocked (replaces the 0009 function; same behaviour otherwise).
create or replace function public.admin_approve_job(p_job uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_poster uuid; v_email text;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select j.posted_by into v_poster from public.jobs j where j.id = p_job and j.source = 'direct' and j.status = 'pending';
  if not found then raise exception 'This role is not waiting for review'; end if;
  if v_poster is not null then
    select u.email into v_email from auth.users u where u.id = v_poster;
    if exists (select 1 from public.profiles where id = v_poster and suspended_at is not null) then raise exception 'The poster is suspended'; end if;
    if public.is_email_blocked(v_email) then raise exception 'The poster is blocked'; end if;
  end if;
  update public.jobs set status = 'live', rejection_reason = null where id = p_job and source = 'direct' and status = 'pending';
  insert into public.admin_actions (admin_id, action, target_id) values (auth.uid(), 'approve_job', p_job::text);
end $$;
revoke all on function public.admin_approve_job(uuid) from public, anon;
grant execute on function public.admin_approve_job(uuid) to authenticated;

-- Approve or reject many at once. Each role goes through the same single-role function (so each gets its own audit row);
-- one that someone else already handled is skipped, not an error. At most 50 per call.
create or replace function public.admin_review_bulk(p_jobs uuid[], p_action text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare j uuid; done int := 0; skipped int := 0; failed int := 0;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_action not in ('approve', 'reject') then raise exception 'Unknown action'; end if;
  if p_jobs is null or cardinality(p_jobs) = 0 or cardinality(p_jobs) > 50 then raise exception 'Choose 1 to 50 roles'; end if;
  if p_action = 'reject' and (nullif(trim(coalesce(p_reason, '')), '') is null or length(p_reason) > 300) then
    raise exception 'A reason of 1 to 300 characters is required';
  end if;
  for j in select distinct unnest(p_jobs) loop
    begin
      if p_action = 'approve' then perform public.admin_approve_job(j); else perform public.admin_reject_job(j, p_reason); end if;
      done := done + 1;
    exception when others then
      if sqlerrm like '%not waiting for review%' then skipped := skipped + 1; else failed := failed + 1; end if;
    end;
  end loop;
  return jsonb_build_object('done', done, 'skipped', skipped, 'failed', failed);
end $$;

-- Jobs tab: every job, searchable by title or company, filterable by status and source. 25 a page; total_count is the whole match.
create or replace function public.admin_jobs(p_q text default null, p_status text default null, p_source text default null, p_offset integer default 0)
returns table (id uuid, title text, status text, source text, company_name text, company_slug text, posted_at timestamptz, first_seen_at timestamptz,
               last_verified_at timestamptz, closed_at timestamptz, closed_by_admin boolean, admin_closed_reason text, total_count bigint)
language plpgsql stable security definer set search_path = public as $$
declare v_q text := nullif(trim(coalesce(p_q, '')), '');
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_q is not null then v_q := '%' || replace(replace(replace(left(v_q, 60), '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;
  return query
    select j.id, j.title, j.status, j.source, c.name, c.slug, j.posted_at, j.first_seen_at, j.last_verified_at, j.closed_at,
           j.closed_by_admin, j.admin_closed_reason, count(*) over ()
      from public.jobs j join public.companies c on c.id = j.company_id
     where (v_q is null or j.title ilike v_q or c.name ilike v_q)
       and (nullif(p_status, '') is null or j.status = p_status)
       and (nullif(p_source, '') is null or j.source = p_source)
     order by j.first_seen_at desc, j.id
     limit 25 offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function public.admin_close_job(p_job uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_reason text := nullif(trim(coalesce(p_reason, '')), ''); n int;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_reason is null or length(v_reason) > 300 then raise exception 'A reason of 1 to 300 characters is required'; end if;
  perform set_config('app.admin_job_action', '1', true);
  update public.jobs set status = 'closed', closed_at = now(), closed_by_admin = true, admin_closed_reason = v_reason
   where id = p_job and status in ('live', 'pending');
  get diagnostics n = row_count;
  perform set_config('app.admin_job_action', '', true);
  if n = 0 then raise exception 'This role is not open'; end if;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'close_job', p_job::text, v_reason);
end $$;

-- Reopen a closed job. An ATS job the company no longer lists is closed again by the next ingest, which is correct.
create or replace function public.admin_reopen_job(p_job uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_reason text := nullif(trim(coalesce(p_reason, '')), ''); n int;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_reason is null or length(v_reason) > 300 then raise exception 'A reason of 1 to 300 characters is required'; end if;
  perform set_config('app.admin_job_action', '1', true);
  -- A direct role that was never approved goes back to the review queue, not live.
  update public.jobs set status = case when source = 'direct' and first_live_at is null then 'pending' else 'live' end,
         closed_at = null, closed_by_admin = false, admin_closed_reason = null, last_verified_at = now()
   where id = p_job and status = 'closed';
  get diagnostics n = row_count;
  perform set_config('app.admin_job_action', '', true);
  if n = 0 then raise exception 'This role is not closed'; end if;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'reopen_job', p_job::text, v_reason);
end $$;

-- Users tab.
create or replace function public.admin_users(p_q text default null, p_offset integer default 0)
returns table (id uuid, email text, full_name text, role text, intent text, created_at timestamptz, posts integer, applications integer,
               suspended_at timestamptz, suspended_reason text, blocked boolean, total_count bigint)
language plpgsql stable security definer set search_path = public as $$
declare v_q text := nullif(trim(coalesce(p_q, '')), '');
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_q is not null then v_q := '%' || replace(replace(replace(left(v_q, 60), '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;
  return query
    select p.id, u.email::text, p.full_name, p.role, p.intent, p.created_at,
           (select count(*)::int from public.jobs j where j.posted_by = p.id and j.source = 'direct'),
           (select count(*)::int from public.applications a where a.applicant_user_id = p.id),
           p.suspended_at, p.suspended_reason, public.is_email_blocked(u.email), count(*) over ()
      from public.profiles p join auth.users u on u.id = p.id
     where (v_q is null or u.email ilike v_q or p.full_name ilike v_q)
     order by p.created_at desc, p.id
     limit 25 offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Make or remove an admin. Never yourself; removing is refused if it would leave no admin.
create or replace function public.admin_set_admin(p_user uuid, p_make boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found'; end if;
  if p_make then
    if exists (select 1 from public.profiles where id = p_user and suspended_at is not null) then raise exception 'Unsuspend this user first'; end if;
    update public.profiles set role = 'admin' where id = p_user and role <> 'admin';
  else
    if (select count(*) from public.profiles where role = 'admin') <= 1 then raise exception 'You cannot remove the last admin'; end if;
    update public.profiles set role = 'member' where id = p_user and role = 'admin';
  end if;
  if not found then raise exception 'Nothing to change'; end if;
  insert into public.admin_actions (admin_id, action, target_id) values (auth.uid(), case when p_make then 'make_admin' else 'remove_admin' end, p_user::text);
end $$;

create or replace function public.admin_suspend_user(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_reason is null or length(v_reason) > 300 then raise exception 'A reason of 1 to 300 characters is required'; end if;
  if p_user = auth.uid() then raise exception 'You cannot suspend yourself'; end if;
  if exists (select 1 from public.profiles where id = p_user and role = 'admin') then raise exception 'Remove admin first'; end if;
  update public.profiles set suspended_at = now(), suspended_reason = v_reason, suspended_by = auth.uid() where id = p_user and suspended_at is null;
  if not found then raise exception 'Nothing to change'; end if;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'suspend_user', p_user::text, v_reason);
end $$;

create or replace function public.admin_unsuspend_user(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_reason is null or length(v_reason) > 300 then raise exception 'A reason of 1 to 300 characters is required'; end if;
  update public.profiles set suspended_at = null, suspended_reason = null, suspended_by = null where id = p_user and suspended_at is not null;
  if not found then raise exception 'Nothing to change'; end if;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'unsuspend_user', p_user::text, v_reason);
end $$;

-- Blocklist.
create or replace function public.admin_blocklist()
returns table (value text, note text, created_at timestamptz, added_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select s.email, s.note, s.created_at, u.email::text
      from public.email_suppression s left join auth.users u on u.id = s.created_by
     where s.reason = 'blocked' order by s.created_at desc limit 200;
end $$;

-- An address ("a@b.com") or a whole domain ("b.com" or "@b.com"). Refused: anything that would block an admin, a whole free-mail
-- provider, or an address already on the suppression list for another reason (blocking would overwrite that fact).
create or replace function public.admin_block(p_value text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(coalesce(p_value, ''))); v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if v_note is not null and length(v_note) > 300 then raise exception 'The note is too long'; end if;
  if position('@' in v) = 0 then v := '@' || v; end if;                       -- a bare domain
  if v ~ '^@' then
    if v !~ '^@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then raise exception 'That is not a valid domain'; end if;
    if public.is_free_email_domain(substr(v, 2)) then raise exception 'Block individual addresses on free-mail domains, not the whole domain'; end if;
  elsif v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v) > 200 then
    raise exception 'That is not a valid email address';
  end if;
  if exists (select 1 from public.profiles p join auth.users u on u.id = p.id
              where p.role = 'admin' and (lower(u.email) = v or '@' || lower(split_part(u.email, '@', 2)) = v)) then
    raise exception 'That would block an admin';
  end if;
  if exists (select 1 from public.email_suppression where email = v and reason <> 'blocked') then
    raise exception 'Already on the suppression list for another reason';
  end if;
  insert into public.email_suppression (email, reason, note, created_by) values (v, 'blocked', v_note, auth.uid())
    on conflict (email) do update set note = excluded.note, created_by = excluded.created_by;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'block_email', v, v_note);
end $$;

create or replace function public.admin_unblock(p_value text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(coalesce(p_value, '')));
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  delete from public.email_suppression where email = v and reason = 'blocked';
  if not found then raise exception 'Not on the blocklist'; end if;
  insert into public.admin_actions (admin_id, action, target_id) values (auth.uid(), 'unblock_email', v);
end $$;

-- Audit log: now names users and blocklist entries too.
create or replace function public.admin_audit_log(p_limit integer default 100)
returns table (id bigint, created_at timestamptz, admin_email text, action text, target_id text, target_label text, note text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select a.id, a.created_at, u.email::text, a.action, a.target_id,
           case when a.action in ('approve_job', 'reject_job', 'close_job', 'reopen_job')
                  then (select j.title from public.jobs j where j.id::text = a.target_id)
                when a.action in ('opt_out_company', 'opt_in_company')
                  then (select c.name from public.companies c where c.id::text = a.target_id)
                when a.action in ('make_admin', 'remove_admin', 'suspend_user', 'unsuspend_user')
                  then (select t.email::text from auth.users t where t.id::text = a.target_id)
                when a.action in ('block_email', 'unblock_email') then a.target_id
           end,
           a.note
    from public.admin_actions a left join auth.users u on u.id = a.admin_id
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 100);
end $$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- 4. Grants: signed-in users can call them, and each one re-checks is_admin().
-- ---------------------------------------------------------------------------------------------------------------------------
revoke all on function public.admin_overview() from public, anon;
revoke all on function public.admin_review_queue_v2() from public, anon;
revoke all on function public.admin_review_bulk(uuid[], text, text) from public, anon;
revoke all on function public.admin_jobs(text, text, text, integer) from public, anon;
revoke all on function public.admin_close_job(uuid, text) from public, anon;
revoke all on function public.admin_reopen_job(uuid, text) from public, anon;
revoke all on function public.admin_users(text, integer) from public, anon;
revoke all on function public.admin_set_admin(uuid, boolean) from public, anon;
revoke all on function public.admin_suspend_user(uuid, text) from public, anon;
revoke all on function public.admin_unsuspend_user(uuid, text) from public, anon;
revoke all on function public.admin_blocklist() from public, anon;
revoke all on function public.admin_block(text, text) from public, anon;
revoke all on function public.admin_unblock(text) from public, anon;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_review_queue_v2() to authenticated;
grant execute on function public.admin_review_bulk(uuid[], text, text) to authenticated;
grant execute on function public.admin_jobs(text, text, text, integer) to authenticated;
grant execute on function public.admin_close_job(uuid, text) to authenticated;
grant execute on function public.admin_reopen_job(uuid, text) to authenticated;
grant execute on function public.admin_users(text, integer) to authenticated;
grant execute on function public.admin_set_admin(uuid, boolean) to authenticated;
grant execute on function public.admin_suspend_user(uuid, text) to authenticated;
grant execute on function public.admin_unsuspend_user(uuid, text) to authenticated;
grant execute on function public.admin_blocklist() to authenticated;
grant execute on function public.admin_block(text, text) to authenticated;
grant execute on function public.admin_unblock(text) to authenticated;

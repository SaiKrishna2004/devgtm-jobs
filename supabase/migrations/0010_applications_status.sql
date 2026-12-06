-- DevGTM Jobs: "My applications".
-- In-app applications get a status the EMPLOYER sets (received ... not_selected) and 'withdrawn', which only the
-- APPLICANT can set. Decided here, in security definer functions; the app only calls them. Direct UPDATE on
-- applications stays revoked (0004), so there is no other way to change a status.
-- Candidates read only their own applications; the functions below return no other applicant's data and there is no
-- employer-notes column (keep it that way).

alter table public.applications
  add column status text not null default 'received'
    check (status in ('received', 'reviewing', 'shortlisted', 'interviewing', 'offer', 'not_selected', 'withdrawn')),
  add column status_updated_at timestamptz not null default now();

alter table public.admin_actions drop constraint if exists admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check
  check (action in ('approve_job','reject_job','close_job','opt_out_company','opt_in_company','resolve_report','set_application_status'));

-- The only way to change an application's status.
create or replace function public.set_application_status(p_app uuid, p_status text)
returns text language plpgsql security definer set search_path = public as $$
declare
  a public.applications%rowtype;
  v_poster uuid;
  v_uid uuid := auth.uid();
  v_admin boolean := public.is_admin();
begin
  if v_uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  -- Validate the status BEFORE looking anything up, so the error never says whether an application exists.
  if p_status not in ('withdrawn', 'received', 'reviewing', 'shortlisted', 'interviewing', 'offer', 'not_selected') then
    raise exception 'Unknown status';
  end if;
  select * into a from public.applications where id = p_app for update;
  if not found then raise exception 'Application not found'; end if;       -- same answer whether it exists or not
  select posted_by into v_poster from public.jobs where id = a.job_id;

  if p_status = 'withdrawn' then
    if a.applicant_user_id is distinct from v_uid then raise exception 'Application not found'; end if;
    if a.status = 'withdrawn' then return a.status; end if;
  elsif p_status in ('received', 'reviewing', 'shortlisted', 'interviewing', 'offer', 'not_selected') then
    if v_poster is distinct from v_uid and not v_admin then raise exception 'Application not found'; end if;
    if a.status = 'withdrawn' then raise exception 'The applicant withdrew this application'; end if;
    if v_poster is distinct from v_uid and v_admin then
      insert into public.admin_actions (admin_id, action, target_id, note)
        values (v_uid, 'set_application_status', p_app::text, p_status);
    end if;
  end if;

  update public.applications set status = p_status, status_updated_at = now() where id = p_app;
  return p_status;
end $$;

-- A candidate's own applications, with the job and company (also after the job closed, when RLS hides the job).
create or replace function public.my_applications()
returns table (id uuid, status text, status_updated_at timestamptz, created_at timestamptz,
               job_id uuid, job_title text, job_open boolean, company_name text, company_slug text)
language sql stable security definer set search_path = public as $$
  select a.id, a.status, a.status_updated_at, a.created_at, j.id,
         case when j.status = 'live' or j.first_live_at is not null or j.source <> 'direct' then j.title else 'Closed role' end,
         (j.status = 'live'), c.name, c.slug
  from public.applications a
  join public.jobs j on j.id = a.job_id
  join public.companies c on c.id = j.company_id
  where a.applicant_user_id = auth.uid()
  order by a.status_updated_at desc;
$$;

-- A candidate's saved/tracked jobs. A job that is no longer live shows as closed instead of disappearing
-- (and without leaking why: pending/rejected/closed all read as closed).
create or replace function public.my_saved_jobs()
returns table (job_id uuid, stage text, updated_at timestamptz,
               job_title text, job_open boolean, company_name text, company_slug text)
language sql stable security definer set search_path = public as $$
  select s.job_id, s.stage, s.updated_at,
         -- A title is shown only if it was ever public; saving a UUID of a hidden role reveals nothing.
         case when j.status = 'live' or j.first_live_at is not null or j.source <> 'direct' then j.title else 'Closed role' end,
         (j.status = 'live'), c.name, c.slug
  from public.saved_jobs s
  join public.jobs j on j.id = s.job_id
  join public.companies c on c.id = j.company_id
  where s.user_id = auth.uid()
  order by s.updated_at desc;
$$;

revoke all on function public.set_application_status(uuid, text) from public, anon;
revoke all on function public.my_applications() from public, anon;
revoke all on function public.my_saved_jobs() from public, anon;
grant execute on function public.set_application_status(uuid, text) to authenticated;
grant execute on function public.my_applications() to authenticated;
grant execute on function public.my_saved_jobs() to authenticated;

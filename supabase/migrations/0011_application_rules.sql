-- DevGTM Jobs: application status transition rules, and what happens to applications when a user is deleted.
-- WRITTEN BUT NOT USED BY THE APP YET (no app code depends on it). Safe to apply any time after 0010.
--
-- 1. Transition rules (decided in the database, like every status rule):
--    employer:  received -> reviewing -> shortlisted -> interviewing -> offer, and any open status -> not_selected.
--               They may correct a mistake by one step back, but never out of offer/not_selected back to the start,
--               and never touch a withdrawn application.
--    applicant: may withdraw only while the application is still open (not after an offer or a decision).
-- 2. applications.applicant_user_id now has ON DELETE SET NULL, so deleting an account no longer fails because of
--    its applications (the employer keeps the application until the 180-day purge, as the withdraw dialog says).

alter table public.applications drop constraint if exists applications_applicant_user_id_fkey;
alter table public.applications
  add constraint applications_applicant_user_id_fkey
  foreign key (applicant_user_id) references auth.users(id) on delete set null;

create or replace function public.application_status_rank(p text)
returns integer language sql immutable set search_path = '' as $$
  select case p when 'received' then 1 when 'reviewing' then 2 when 'shortlisted' then 3
                when 'interviewing' then 4 when 'offer' then 5 else null end;
$$;

create or replace function public.set_application_status(p_app uuid, p_status text)
returns text language plpgsql security definer set search_path = public as $$
declare
  a public.applications%rowtype;
  v_poster uuid;
  v_uid uuid := auth.uid();
  v_admin boolean := public.is_admin();
  v_from integer;
  v_to integer;
begin
  if v_uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_status not in ('withdrawn', 'received', 'reviewing', 'shortlisted', 'interviewing', 'offer', 'not_selected') then
    raise exception 'Unknown status';
  end if;
  select * into a from public.applications where id = p_app for update;
  if not found then raise exception 'Application not found'; end if;
  select posted_by into v_poster from public.jobs where id = a.job_id;

  if p_status = 'withdrawn' then
    if a.applicant_user_id is distinct from v_uid then raise exception 'Application not found'; end if;
    if a.status = 'withdrawn' then return a.status; end if;
    if a.status in ('offer', 'not_selected') then raise exception 'This application has already been decided'; end if;
  else
    if v_poster is distinct from v_uid and not v_admin then raise exception 'Application not found'; end if;
    if a.status = 'withdrawn' then raise exception 'The applicant withdrew this application'; end if;
    if a.status = p_status then return a.status; end if;
    v_from := public.application_status_rank(a.status);
    v_to   := public.application_status_rank(p_status);
    if a.status = 'not_selected' then
      raise exception 'This application was already closed as not selected';
    elsif p_status <> 'not_selected' and v_to < v_from - 1 then
      raise exception 'A status can only move back one step';
    elsif a.status = 'offer' and p_status <> 'not_selected' and p_status <> 'interviewing' then
      raise exception 'An offer can only be withdrawn or reverted to interviewing';
    end if;
    if v_poster is distinct from v_uid and v_admin then
      insert into public.admin_actions (admin_id, action, target_id, note)
        values (v_uid, 'set_application_status', p_app::text, p_status);
    end if;
  end if;

  update public.applications set status = p_status, status_updated_at = now() where id = p_app;
  return p_status;
end $$;

revoke all on function public.set_application_status(uuid, text) from public, anon;
grant execute on function public.set_application_status(uuid, text) to authenticated;

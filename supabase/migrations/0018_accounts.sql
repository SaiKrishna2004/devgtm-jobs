-- DevGTM Jobs: account basics (FIX_QUEUE 34). Profile fields, a private bucket for a default resume, an audit table for account
-- deletion, and foreign keys that no longer block deleting a user. Additive except the five foreign keys (set null instead of restrict).
-- DEPLOY ORDER: apply BEFORE the app deploy (the app selects the new profile columns).

-- 1. Profile fields. full_name already exists. Everything is optional except that the app asks for a name on first sign-in.
alter table public.profiles
  add column intent              text check (intent in ('seeker', 'hirer', 'both')),
  add column headline            text check (char_length(headline) <= 100),
  add column country             text check (char_length(country) <= 60),
  add column linkedin_url        text,
  add column default_resume_path text,
  add column onboarded_at        timestamptz;

alter table public.profiles
  add constraint profiles_full_name_len check (char_length(full_name) <= 120),
  -- Only https://linkedin.com/... or https://www.linkedin.com/..., no spaces, at most 300 characters.
  add constraint profiles_linkedin_url_ok check (linkedin_url is null or (
    char_length(linkedin_url) <= 300 and linkedin_url ~* '^https://(www\.)?linkedin\.com/[^[:space:]]+$')),
  -- The default resume lives in the user's own folder: <their id>/resume.pdf. A profile cannot point at someone else's file.
  add constraint profiles_default_resume_ok check (default_resume_path is null or default_resume_path = id::text || '/resume.pdf');

-- 2. Own row only. The old update policy demanded role = 'member', which locked admins out of their own profile.
--    The role itself is now protected by a trigger, so the policy only has to say "your row".
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create or replace function public.guard_profile_update() returns trigger
language plpgsql set search_path = public as $$
begin
  -- auth.uid() is null for the service role and the SQL editor: that is how the owner makes an admin.
  if auth.uid() is not null then
    if new.role is distinct from old.role then raise exception 'role cannot be changed'; end if;
    if new.id is distinct from old.id or new.created_at is distinct from old.created_at then raise exception 'profile identity cannot be changed'; end if;
  end if;
  return new;
end $$;
create trigger profiles_guard_update before update on public.profiles
  for each row execute function public.guard_profile_update();
revoke all on function public.guard_profile_update() from public, anon, authenticated;

-- 3. Private bucket for the default resume: <user id>/resume.pdf, PDF only, 5 MB, only its owner can touch it.
--    (Resumes attached to an application stay in the separate 'resumes' bucket, readable only by the job's poster.)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-resumes', 'profile-resumes', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy profile_resumes_select on storage.objects for select to authenticated
  using (bucket_id = 'profile-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy profile_resumes_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text and name = (select auth.uid())::text || '/resume.pdf');
create policy profile_resumes_update on storage.objects for update to authenticated
  using (bucket_id = 'profile-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'profile-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text and name = (select auth.uid())::text || '/resume.pdf');
create policy profile_resumes_delete on storage.objects for delete to authenticated
  using (bucket_id = 'profile-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 4. Audit trail for account deletion. No foreign key on purpose: the row must outlive the user. It holds a random id and counts only,
--    no name, no email. Written by the server (service role); only admins can read it.
create table public.account_audit (
  id         bigserial primary key,
  event      text not null check (event in ('account_deleted')),
  subject_id uuid not null,
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.account_audit enable row level security;
create policy account_audit_read on public.account_audit for select to authenticated using ((select public.is_admin()));
revoke all on public.account_audit from anon, authenticated;
grant select on public.account_audit to authenticated;

-- 5. Deleting a user must not be blocked by what they leave behind. Their applications, their apply clicks, the jobs they posted and
--    the companies they created stay, detached from the account (the app closes the user's own direct jobs before deleting).
alter table public.companies    drop constraint companies_created_by_fkey,
  add constraint companies_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;
alter table public.jobs         drop constraint jobs_posted_by_fkey,
  add constraint jobs_posted_by_fkey foreign key (posted_by) references auth.users(id) on delete set null;
alter table public.applications drop constraint applications_applicant_user_id_fkey,
  add constraint applications_applicant_user_id_fkey foreign key (applicant_user_id) references auth.users(id) on delete set null;
alter table public.apply_clicks drop constraint apply_clicks_user_id_fkey,
  add constraint apply_clicks_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;
-- admin_actions.admin_id stays restrictive: an admin's audit history is never silently detached. Admins cannot self-delete in the app.

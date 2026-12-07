-- Run after 01-14 and migration 0018 on the same LOCAL test database. LOCAL ONLY (fake auth/storage schemas, inserts rows).
-- Proves: a profile is own-row only and its fields are validated by the database; the role cannot be changed through the API (not even
-- by an admin on themselves); the default resume bucket is per user; the deletion audit table is admin-read only; and deleting a user works
-- (profile, saved items and searches go; applications, jobs, clicks and companies stay, detached). Every "blocked" write is followed by a
-- check that the data is unchanged.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users(id,email) values
  ('c1c1c1c1-0000-0000-0000-000000000001','acct1@gmail.com'),
  ('c2c2c2c2-0000-0000-0000-000000000002','acct2@gmail.com'),
  ('c3c3c3c3-0000-0000-0000-000000000003','boss@gmail.com') on conflict do nothing;
update profiles set role = 'admin' where id = 'c3c3c3c3-0000-0000-0000-000000000003';
-- Same grants the real project has on storage (the stub only grants select/insert).
grant update, delete on storage.objects to authenticated;
grant select, update on public.profiles to authenticated;

-- 1. The owner edits their own profile, every new field.
set role authenticated;
select set_config('request.jwt.claim.sub','c1c1c1c1-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"acct1@gmail.com"}',false);
update profiles set full_name='Ada Lovelace', intent='both', headline='Senior AE', country='United Kingdom', linkedin_url='https://www.linkedin.com/in/ada',
  default_resume_path='c1c1c1c1-0000-0000-0000-000000000001/resume.pdf', onboarded_at=now() where id = auth.uid();
select 'owner edits own profile' as case, full_name, intent, case when full_name='Ada Lovelace' and intent='both' and onboarded_at is not null then 'ok' else '(bad)' end as verdict from profiles where id = auth.uid();
update profiles set linkedin_url='https://linkedin.com/in/ada-l' where id = auth.uid();
select 'plain linkedin.com is accepted' as case, linkedin_url, case when linkedin_url='https://linkedin.com/in/ada-l' then 'ok' else '(bad)' end as verdict from profiles where id = auth.uid();

-- 2. Another user cannot touch it: zero rows, and the data is unchanged.
select set_config('request.jwt.claim.sub','c2c2c2c2-0000-0000-0000-000000000002',false), set_config('request.jwt.claims','{"email":"acct2@gmail.com"}',false);
do $$ declare n int; begin update profiles set full_name='hijacked' where id = 'c1c1c1c1-0000-0000-0000-000000000001'; get diagnostics n = row_count;
  if n > 0 then raise notice 'UPDATED SOMEONE ELSES PROFILE (bad)'; else raise notice 'blocked ok: update of another profile touched 0 rows'; end if;
  exception when others then raise notice 'blocked ok: update of another profile errored'; end $$;
select 'other users cannot read my profile' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from profiles where id = 'c1c1c1c1-0000-0000-0000-000000000001';
reset role;
select 'profile unchanged after the other user''s attempt' as case, full_name, case when full_name = 'Ada Lovelace' then 'ok' else '(bad)' end as verdict from profiles where id = 'c1c1c1c1-0000-0000-0000-000000000001';

-- 3. The role cannot be changed through the API: not by a member, not by an admin on themselves.
set role authenticated;
select set_config('request.jwt.claim.sub','c2c2c2c2-0000-0000-0000-000000000002',false), set_config('request.jwt.claims','{"email":"acct2@gmail.com"}',false);
do $$ begin update profiles set role='admin' where id = auth.uid(); raise notice 'MEMBER MADE THEMSELVES ADMIN (bad)'; exception when others then raise notice 'blocked ok: member cannot change role (%)', sqlerrm; end $$;
select set_config('request.jwt.claim.sub','c3c3c3c3-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"boss@gmail.com"}',false);
update profiles set headline = 'Admin can edit their own profile' where id = auth.uid();
select 'admin edits own profile' as case, headline, case when headline = 'Admin can edit their own profile' then 'ok' else '(bad)' end as verdict from profiles where id = auth.uid();
do $$ begin update profiles set role='member' where id = auth.uid(); raise notice 'ADMIN CHANGED OWN ROLE (bad)'; exception when others then raise notice 'blocked ok: admin cannot change role through the API'; end $$;
reset role;
select 'roles unchanged' as case, string_agg(email || '=' || role, ', ' order by email) as roles,
  case when bool_and((email = 'boss@gmail.com' and role = 'admin') or (email <> 'boss@gmail.com' and role = 'member')) then 'ok' else '(bad)' end as verdict
from profiles p join auth.users u on u.id = p.id where u.email in ('acct1@gmail.com','acct2@gmail.com','boss@gmail.com');

-- 4. The database validates every field (a client can skip the form and call the API directly).
set role authenticated;
select set_config('request.jwt.claim.sub','c2c2c2c2-0000-0000-0000-000000000002',false), set_config('request.jwt.claims','{"email":"acct2@gmail.com"}',false);
do $$ declare v text; begin
  foreach v in array array['http://linkedin.com/in/x','https://linkedin.com.evil.com/in/x','https://evil.com/linkedin.com/in/x','javascript:alert(1)','https://linkedin.com/in/a b','https://notlinkedin.com/in/x','https://linkedin.com','https://www.linkedin.com.evil.io/']
  loop
    begin update profiles set linkedin_url = v where id = auth.uid(); raise notice 'LINKEDIN ACCEPTED % (bad)', v; exception when check_violation then raise notice 'blocked ok: linkedin %', v; end;
  end loop;
end $$;
do $$ begin update profiles set linkedin_url = 'https://linkedin.com/in/' || repeat('a', 300) where id = auth.uid(); raise notice 'LONG LINKEDIN ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: linkedin over 300 characters'; end $$;
do $$ begin update profiles set headline = repeat('x', 101) where id = auth.uid(); raise notice 'LONG HEADLINE ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: headline over 100'; end $$;
do $$ begin update profiles set full_name = repeat('x', 121) where id = auth.uid(); raise notice 'LONG NAME ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: name over 120'; end $$;
do $$ begin update profiles set country = repeat('x', 61) where id = auth.uid(); raise notice 'LONG COUNTRY ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: country over 60'; end $$;
do $$ begin update profiles set country = 'Narnia' where id = auth.uid(); raise notice 'UNKNOWN COUNTRY ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: country not on the list'; end $$;
do $$ begin update profiles set country = 'united kingdom' where id = auth.uid(); raise notice 'NON-CANONICAL COUNTRY ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: country must be the canonical spelling'; end $$;
do $$ begin update profiles set country = 'Germany' where id = auth.uid(); raise notice 'canonical country accepted ok'; exception when others then raise notice 'CANONICAL COUNTRY REFUSED (bad)'; end $$;
do $$ begin update profiles set intent = 'wizard' where id = auth.uid(); raise notice 'BAD INTENT ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: unknown intent'; end $$;
do $$ begin update profiles set default_resume_path = 'c1c1c1c1-0000-0000-0000-000000000001/resume.pdf' where id = auth.uid(); raise notice 'POINTED AT SOMEONE ELSES RESUME (bad)'; exception when check_violation then raise notice 'blocked ok: default resume must be in your own folder'; end $$;
do $$ begin update profiles set default_resume_path = 'c2c2c2c2-0000-0000-0000-000000000002/../x.pdf' where id = auth.uid(); raise notice 'ODD RESUME PATH ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: default resume path must be <id>/resume.pdf'; end $$;
reset role;
select 'bad values left no trace' as case, linkedin_url, headline, full_name, intent, default_resume_path,
  case when linkedin_url is null and headline is null and coalesce(full_name,'') = '' and intent is null and default_resume_path is null then 'ok' else '(bad)' end as verdict
from profiles where id = 'c2c2c2c2-0000-0000-0000-000000000002';

-- 5. Default resume bucket: per user. Each user writes only <their id>/resume.pdf and reads only their own.
insert into storage.objects(bucket_id, name) values ('profile-resumes', 'c1c1c1c1-0000-0000-0000-000000000001/resume.pdf');
set role authenticated;
select set_config('request.jwt.claim.sub','c2c2c2c2-0000-0000-0000-000000000002',false), set_config('request.jwt.claims','{"email":"acct2@gmail.com"}',false);
select 'user cannot list another user''s resume' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from storage.objects where bucket_id = 'profile-resumes';
do $$ begin insert into storage.objects(bucket_id, name) values ('profile-resumes', 'c1c1c1c1-0000-0000-0000-000000000001/resume.pdf'); raise notice 'WROTE INTO ANOTHER USERS FOLDER (bad)'; exception when others then raise notice 'blocked ok: cannot write into another user''s folder'; end $$;
do $$ begin insert into storage.objects(bucket_id, name) values ('profile-resumes', 'c2c2c2c2-0000-0000-0000-000000000002/other-name.pdf'); raise notice 'WROTE A DIFFERENT FILE NAME (bad)'; exception when others then raise notice 'blocked ok: only <id>/resume.pdf'; end $$;
do $$ declare n int; begin delete from storage.objects where bucket_id = 'profile-resumes'; get diagnostics n = row_count; if n > 0 then raise notice 'DELETED ANOTHER USERS RESUME (bad)'; else raise notice 'blocked ok: delete of another user''s resume touched 0 rows'; end if; exception when others then raise notice 'blocked ok: delete errored'; end $$;
insert into storage.objects(bucket_id, name) values ('profile-resumes', 'c2c2c2c2-0000-0000-0000-000000000002/resume.pdf');
select 'user reads only their own resume' as case, count(*) as rows, case when count(*) = 1 and bool_and(name like 'c2c2c2c2%') then 'ok' else '(bad)' end as verdict from storage.objects where bucket_id = 'profile-resumes';
reset role;
select 'the first user''s resume survived' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from storage.objects where bucket_id = 'profile-resumes' and name = 'c1c1c1c1-0000-0000-0000-000000000001/resume.pdf';
set role anon;
do $$ declare n int; begin select count(*) into n from storage.objects where bucket_id = 'profile-resumes'; if n > 0 then raise notice 'ANON SEES PROFILE RESUMES (bad): %', n; else raise notice 'blocked ok: anon sees no profile resumes'; end if; exception when others then raise notice 'blocked ok: anon has no access to profile resumes'; end $$;
reset role;
select 'bucket is private, PDF only, 5 MB' as case, public, file_size_limit, allowed_mime_types,
  case when not public and file_size_limit = 5242880 and allowed_mime_types = array['application/pdf'] then 'ok' else '(bad)' end as verdict from storage.buckets where id = 'profile-resumes';

-- 6. The deletion audit table: the server writes it; only admins read it.
insert into account_audit(event, subject_id, detail) values ('account_deleted', 'c1c1c1c1-0000-0000-0000-000000000001', '{"resumes_removed":1}');
set role authenticated;
select set_config('request.jwt.claim.sub','c2c2c2c2-0000-0000-0000-000000000002',false), set_config('request.jwt.claims','{"email":"acct2@gmail.com"}',false);
select 'member cannot read the audit table' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from account_audit;
do $$ begin insert into account_audit(event, subject_id) values ('account_deleted', 'c2c2c2c2-0000-0000-0000-000000000002'); raise notice 'MEMBER WROTE AN AUDIT ROW (bad)'; exception when others then raise notice 'blocked ok: member cannot write audit rows'; end $$;
select set_config('request.jwt.claim.sub','c3c3c3c3-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"boss@gmail.com"}',false);
select 'admin reads the audit table' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from account_audit;
reset role;
select 'audit table untouched by members' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from account_audit;
set role anon;
do $$ declare n int; begin select count(*) into n from account_audit; if n > 0 then raise notice 'ANON READ THE AUDIT TABLE (bad): % rows', n; else raise notice 'blocked ok: anon sees 0 audit rows'; end if; exception when others then raise notice 'blocked ok: anon cannot read the audit table'; end $$;
reset role;

-- 7. Deleting a user works and leaves the right things behind.
-- (No signed-in claim while loading fixtures: the guard trigger stamps posted_by with auth.uid() on insert.)
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into companies(id, slug, name, domain, created_by) values ('d1d1d1d1-0000-0000-0000-000000000001','acct-co','Acct Co','acct-co.dev','c1c1c1c1-0000-0000-0000-000000000001');
insert into jobs(company_id, source, external_id, title, role_family, workplace, status, posted_by)
  values ('d1d1d1d1-0000-0000-0000-000000000001','direct','acct-job','Acct Job','sales','remote','closed','c1c1c1c1-0000-0000-0000-000000000001');
insert into applications(job_id, applicant_user_id, name, email) values ((select id from jobs where title = 'Acct Job'), 'c1c1c1c1-0000-0000-0000-000000000001', 'Ada Lovelace', 'acct1@gmail.com');
insert into apply_clicks(job_id, user_id) values ((select id from jobs where title = 'Acct Job'), 'c1c1c1c1-0000-0000-0000-000000000001');
insert into saved_jobs(user_id, job_id) values ('c1c1c1c1-0000-0000-0000-000000000001', (select id from jobs where title = 'Acct Job'));
insert into saved_searches(user_id, name, params) values ('c1c1c1c1-0000-0000-0000-000000000001', 'mine', '{"family":"sales"}');
delete from auth.users where id = 'c1c1c1c1-0000-0000-0000-000000000001';
select 'user, profile, saved jobs and searches are gone' as case,
  (select count(*) from auth.users where id = 'c1c1c1c1-0000-0000-0000-000000000001') as users,
  (select count(*) from profiles where id = 'c1c1c1c1-0000-0000-0000-000000000001') as profiles,
  (select count(*) from saved_jobs where user_id = 'c1c1c1c1-0000-0000-0000-000000000001') as saved_jobs,
  (select count(*) from saved_searches where user_id = 'c1c1c1c1-0000-0000-0000-000000000001') as searches,
  case when (select count(*) from auth.users where id = 'c1c1c1c1-0000-0000-0000-000000000001') + (select count(*) from profiles where id = 'c1c1c1c1-0000-0000-0000-000000000001')
          + (select count(*) from saved_jobs where user_id = 'c1c1c1c1-0000-0000-0000-000000000001') + (select count(*) from saved_searches where user_id = 'c1c1c1c1-0000-0000-0000-000000000001') = 0 then 'ok' else '(bad)' end as verdict;
select 'application stays, detached from the account' as case, count(*) as rows, case when count(*) = 1 and bool_and(applicant_user_id is null and email = 'acct1@gmail.com') then 'ok' else '(bad)' end as verdict from applications where job_id = (select id from jobs where title = 'Acct Job');
select 'job and company stay, detached' as case,
  (select posted_by is null from jobs where title = 'Acct Job') as job_detached, (select created_by is null from companies where slug = 'acct-co') as company_detached,
  case when (select posted_by is null from jobs where title = 'Acct Job') and (select created_by is null from companies where slug = 'acct-co') then 'ok' else '(bad)' end as verdict;
select 'apply click stays, detached' as case, count(*) as rows, case when count(*) = 1 and bool_and(user_id is null) then 'ok' else '(bad)' end as verdict from apply_clicks where job_id = (select id from jobs where title = 'Acct Job');
select 'the other users were not touched' as case, count(*) as rows, case when count(*) = 2 then 'ok' else '(bad)' end as verdict from profiles where id in ('c2c2c2c2-0000-0000-0000-000000000002','c3c3c3c3-0000-0000-0000-000000000003');

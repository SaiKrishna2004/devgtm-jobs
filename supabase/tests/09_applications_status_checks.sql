-- Run after 01-08 on the same LOCAL test database. LOCAL ONLY (fake auth schema, inserts rows).
-- Proves: only the job's poster (or an admin) sets employer statuses; only the applicant withdraws; nobody reads
-- another applicant's application; direct UPDATE is impossible; saved jobs of closed roles still show, as closed.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users(id,email) values
  ('77777777-7777-7777-7777-777777777777','cand1@gmail.com'),('88888888-8888-8888-8888-888888888888','cand2@gmail.com') on conflict do nothing;
-- Same grants as production after 0004: no direct writes on applications.
revoke insert, update, delete on public.applications from anon, authenticated;
grant select on public.applications to authenticated;
grant execute on function public.set_application_status(uuid, text), public.my_applications(), public.my_saved_jobs() to authenticated;
revoke all on function public.set_application_status(uuid, text), public.my_applications(), public.my_saved_jobs() from anon;

-- Ana (supabase.com) has a live role; Pat has another company's live role (made live by admin SQL).
insert into jobs(company_id,source,external_id,title,role_family,workplace,status,posted_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001','direct','ap1','Ana Hiring','sales','remote','live','11111111-1111-1111-1111-111111111111'),
  ('dddddddd-0000-0000-0000-000000000001','direct','ap2','Pat Hiring','sales','remote','live','66666666-6666-6666-6666-666666666666');
insert into applications(job_id,applicant_user_id,name,email) values
  ((select id from jobs where title='Ana Hiring'),'77777777-7777-7777-7777-777777777777','Cand One','cand1@gmail.com'),
  ((select id from jobs where title='Ana Hiring'),'88888888-8888-8888-8888-888888888888','Cand Two','cand2@gmail.com'),
  ((select id from jobs where title='Pat Hiring'),'77777777-7777-7777-7777-777777777777','Cand One','cand1@gmail.com');
select 'default status' as case, status, case when status='received' then 'ok' else '(bad)' end as verdict from applications limit 1;

-- 1. Ana (poster of Ana Hiring) sets statuses on her applicants.
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
select set_application_status((select id from applications where email='cand1@gmail.com' and job_id=(select id from jobs where title='Ana Hiring')), 'shortlisted');
select 'poster sets shortlisted' as case, status, case when status='shortlisted' then 'ok' else '(bad)' end as verdict from applications where email='cand1@gmail.com' and job_id=(select id from jobs where title='Ana Hiring');
-- 2. ...but not on another company's applications.
do $$ begin perform set_application_status((select id from applications where job_id=(select id from jobs where title='Pat Hiring')), 'not_selected'); raise notice 'POSTER TOUCHED ANOTHER JOB (bad)'; exception when others then raise notice 'blocked ok: other job (%)', sqlerrm; end $$;
-- 3. ...and cannot withdraw on the applicant's behalf, or invent a status.
do $$ begin perform set_application_status((select id from applications where email='cand2@gmail.com'), 'withdrawn'); raise notice 'POSTER WITHDREW FOR APPLICANT (bad)'; exception when others then raise notice 'blocked ok: poster cannot withdraw (%)', sqlerrm; end $$;
do $$ begin perform set_application_status((select id from applications where email='cand2@gmail.com'), 'hired'); raise notice 'UNKNOWN STATUS (bad)'; exception when others then raise notice 'blocked ok: unknown status (%)', sqlerrm; end $$;
-- 4. Direct UPDATE is impossible.
do $$ begin update applications set status='offer'; raise notice 'DIRECT UPDATE WORKED (bad)'; exception when others then raise notice 'blocked ok: direct update (%)', sqlerrm; end $$;
select 'no application became offer' as case, count(*) as offers, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from applications where status = 'offer';
select 'poster cannot read another job''s applicants' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from applications where job_id = (select id from jobs where title='Pat Hiring');

-- 5. Candidate 1: sees only their own, cannot set an employer status, can withdraw.
select set_config('request.jwt.claim.sub','77777777-7777-7777-7777-777777777777',false), set_config('request.jwt.claims','{"email":"cand1@gmail.com"}',false);
select 'candidate reads only own' as case, count(*) as rows, bool_and(applicant_user_id = '77777777-7777-7777-7777-777777777777') as all_mine,
       case when count(*) = 2 and bool_and(applicant_user_id = '77777777-7777-7777-7777-777777777777') then 'ok' else '(bad)' end as verdict from applications;
select 'my_applications' as case, count(*) as rows, case when count(*) = 2 then 'ok' else '(bad)' end as verdict from my_applications();
do $$ begin perform set_application_status((select id from applications where applicant_user_id='77777777-7777-7777-7777-777777777777' limit 1), 'offer'); raise notice 'CANDIDATE SET OFFER (bad)'; exception when others then raise notice 'blocked ok: candidate cannot set an employer status (%)', sqlerrm; end $$;
do $$ begin perform set_application_status((select id from applications where email='cand2@gmail.com'), 'withdrawn'); raise notice 'WITHDREW SOMEONE ELSES (bad)'; exception when others then raise notice 'blocked ok: cannot withdraw another applicant (%)', sqlerrm; end $$;
select set_application_status((select id from applications where job_id=(select id from jobs where title='Ana Hiring') and applicant_user_id='77777777-7777-7777-7777-777777777777'), 'withdrawn');
select 'applicant withdraws' as case, status, case when status='withdrawn' then 'ok' else '(bad)' end as verdict from applications where job_id=(select id from jobs where title='Ana Hiring') and applicant_user_id='77777777-7777-7777-7777-777777777777';

-- 6. After withdrawal the employer cannot revive it.
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
do $$ begin perform set_application_status((select id from applications where status='withdrawn'), 'reviewing'); raise notice 'REVIVED A WITHDRAWN APPLICATION (bad)'; exception when others then raise notice 'blocked ok: withdrawn stays withdrawn (%)', sqlerrm; end $$;

-- 7. Candidate 2 sees only their own; anon cannot execute the functions.
select set_config('request.jwt.claim.sub','88888888-8888-8888-8888-888888888888',false), set_config('request.jwt.claims','{"email":"cand2@gmail.com"}',false);
select 'candidate 2 reads only own' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from my_applications();
reset role;
select 'anon execute' as case, bool_or(has_function_privilege('anon', p.oid, 'execute')) as anon_can,
       case when not bool_or(has_function_privilege('anon', p.oid, 'execute')) then 'ok' else '(bad)' end as verdict
from pg_proc p where p.proname in ('set_application_status','my_applications','my_saved_jobs') and p.pronamespace = 'public'::regnamespace;

-- 8. An admin can set a status on any job, and it is audited.
set role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-5555-5555-555555555555',false), set_config('request.jwt.claims','{"email":"boss@reo.dev"}',false);
select set_application_status((select id from applications where job_id=(select id from jobs where title='Pat Hiring')), 'reviewing');
select 'admin sets status, audited' as case, (select status from applications where job_id=(select id from jobs where title='Pat Hiring')) as status,
       (select count(*) from admin_actions where action='set_application_status') as audit_rows,
       case when (select count(*) from admin_actions where action='set_application_status') = 1 then 'ok' else '(bad)' end as verdict;

-- 9. Saved jobs: a closed role still shows, as closed; another user's saves are invisible.
reset role;
insert into saved_jobs(user_id, job_id, stage) values
  ('77777777-7777-7777-7777-777777777777', (select id from jobs where title='Ana Hiring'), 'saved'),
  ('88888888-8888-8888-8888-888888888888', (select id from jobs where title='Pat Hiring'), 'applied');
update jobs set status='closed', closed_at=now() where title='Ana Hiring';
set role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-7777-7777-777777777777',false), set_config('request.jwt.claims','{"email":"cand1@gmail.com"}',false);
select 'closed saved job still listed, as closed' as case, count(*) as rows, bool_and(not job_open) as closed_label,
       case when count(*) = 1 and bool_and(not job_open) then 'ok' else '(bad)' end as verdict from my_saved_jobs();
reset role;

-- 10. Saving the UUID of a never-public role reveals no title; an unknown status says nothing about existence.
reset role;
insert into jobs(company_id,source,external_id,title,role_family,workplace,status,posted_by) values
  ('dddddddd-0000-0000-0000-000000000001','direct','h1','Secret Pending Title','sales','remote','pending','66666666-6666-6666-6666-666666666666');
insert into saved_jobs(user_id, job_id, stage) values ('88888888-8888-8888-8888-888888888888', (select id from jobs where title='Secret Pending Title'), 'saved');
set role authenticated;
select set_config('request.jwt.claim.sub','88888888-8888-8888-8888-888888888888',false), set_config('request.jwt.claims','{"email":"cand2@gmail.com"}',false);
select 'hidden role title is masked' as case, string_agg(job_title, ',') as titles,
       case when bool_and(job_title <> 'Secret Pending Title') and bool_or(job_title = 'Closed role') then 'ok' else '(bad)' end as verdict from my_saved_jobs();
do $$ begin perform set_application_status('00000000-0000-0000-0000-00000000dead', 'hired'); exception when others then raise notice 'unknown status on a missing id: %', sqlerrm; end $$;
do $$ begin perform set_application_status((select id from applications limit 1), 'hired'); exception when others then raise notice 'unknown status on a real id: %', sqlerrm; end $$;
reset role;

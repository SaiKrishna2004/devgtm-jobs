-- Run after 01-09 and migration 0011 on the same LOCAL test database. LOCAL ONLY.
-- Proves the transition rules and the ON DELETE SET NULL change.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users(id,email) values ('99999999-9999-9999-9999-999999999999','cand3@gmail.com') on conflict do nothing;
insert into jobs(company_id,source,external_id,title,role_family,workplace,status,posted_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001','direct','r1','Rules Role','sales','remote','live','11111111-1111-1111-1111-111111111111');
insert into applications(job_id,applicant_user_id,name,email) values
  ((select id from jobs where title='Rules Role'),'99999999-9999-9999-9999-999999999999','Cand Three','cand3@gmail.com');
create temp table t_app as select id from applications where email='cand3@gmail.com';
grant select on t_app to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
select set_application_status((select id from t_app), 'reviewing');
select set_application_status((select id from t_app), 'offer');            -- skipping ahead is fine
select 'employer moves forward' as case, status, case when status='offer' then 'ok' else '(bad)' end as verdict from applications where id=(select id from t_app);
do $$ begin perform set_application_status((select id from t_app), 'received'); raise notice 'OFFER BACK TO RECEIVED (bad)'; exception when others then raise notice 'blocked ok: offer back to start (%)', sqlerrm; end $$;
select set_application_status((select id from t_app), 'interviewing');     -- one step back is a correction
select 'employer corrects by one step' as case, status, case when status='interviewing' then 'ok' else '(bad)' end as verdict from applications where id=(select id from t_app);
do $$ begin perform set_application_status((select id from t_app), 'received'); raise notice 'JUMPED BACK THREE STEPS (bad)'; exception when others then raise notice 'blocked ok: more than one step back (%)', sqlerrm; end $$;
select set_application_status((select id from t_app), 'not_selected');
do $$ begin perform set_application_status((select id from t_app), 'reviewing'); raise notice 'REVIVED NOT_SELECTED (bad)'; exception when others then raise notice 'blocked ok: not_selected is final (%)', sqlerrm; end $$;

-- Applicant cannot withdraw after a decision, but can while open.
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false), set_config('request.jwt.claims','{"email":"cand3@gmail.com"}',false);
do $$ begin perform set_application_status((select id from t_app), 'withdrawn'); raise notice 'WITHDREW AFTER DECISION (bad)'; exception when others then raise notice 'blocked ok: withdraw after decision (%)', sqlerrm; end $$;
reset role;
update applications set status='reviewing' where id=(select id from t_app);
set role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false), set_config('request.jwt.claims','{"email":"cand3@gmail.com"}',false);
select set_application_status((select id from t_app), 'withdrawn');
select 'applicant withdraws an open application' as case, status, case when status='withdrawn' then 'ok' else '(bad)' end as verdict from applications where id=(select id from t_app);
reset role;

-- Deleting the account keeps the application, with the link removed.
delete from auth.users where id='99999999-9999-9999-9999-999999999999';
select 'user deleted, application kept' as case, count(*) as rows, bool_and(applicant_user_id is null) as unlinked,
       case when count(*) = 1 and bool_and(applicant_user_id is null) then 'ok' else '(bad)' end as verdict from applications where email='cand3@gmail.com';

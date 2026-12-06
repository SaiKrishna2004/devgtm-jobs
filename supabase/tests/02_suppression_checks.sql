-- Run after 01_rls_checks.sql on the same local database.
reset role;
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('aaaaaaaa-0000-0000-0000-000000000001','ashby','x2','Founding Account Executive','sales','remote');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','x','Founding Account Executive!','sales','remote');
select title, source, status from jobs where title like 'Founding Account%' order by source;
reset role;
-- server-side insert of a second application from the same email (different case)
do $$ begin insert into applications(job_id,name,email) select id,'Zed','Z@Z.com' from jobs where title='Founding AE'; raise notice 'DUPLICATE APPLY ALLOWED (bad)'; exception when unique_violation then raise notice 'blocked ok: duplicate application'; end $$;
select unsubscribe(confirm_token) from subscribers where email='x@y.com';
do $$ begin insert into subscribers(email) values ('X@y.com'); raise notice 'RESUBSCRIBE ALLOWED (bad)'; exception when others then raise notice 'blocked ok: %', sqlerrm; end $$;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);  -- act as the SQL editor (no user)
update companies set opted_out = true where slug='supabase';
set role anon; select count(*) as jobs_visible_after_optout from jobs;

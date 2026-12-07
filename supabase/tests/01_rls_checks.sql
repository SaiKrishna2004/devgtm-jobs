grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage on all sequences in schema public to anon, authenticated;
grant select, insert on storage.objects to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
-- seed as superuser
insert into auth.users(id,email) values ('11111111-1111-1111-1111-111111111111','ana@supabase.com'),('22222222-2222-2222-2222-222222222222','bob@gmail.com');
insert into companies(id,slug,name,domain,ats,ats_slug,devtool_verified) values ('aaaaaaaa-0000-0000-0000-000000000001','supabase','Supabase','supabase.com','ashby','supabase',true);
insert into jobs(company_id,source,external_id,title,role_family,apply_url) values ('aaaaaaaa-0000-0000-0000-000000000001','ashby','x1','Developer Advocate','devrel','https://jobs.ashbyhq.com/supabase/x1');
-- Supabase was ingested (created_by is null). Ana has a supabase.com email, so she can post for it.
-- ana (domain match) posts
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
insert into jobs(company_id,source,external_id,title,role_family) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','ignored','Founding AE','sales');
select title,status,posted_by is not null as has_poster, apply_url from jobs order by created_at;
-- Ana edits the company profile: one-liner changes, domain and verification flags do not
update companies set one_liner='Postgres platform', domain='evil.com', devtool_verified=false where slug='supabase';
select one_liner, domain, devtool_verified from companies where slug='supabase';
reset role;
-- bob (gmail) creates own company and posts -> pending
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false), set_config('request.jwt.claims','{"email":"bob@gmail.com"}',false);
insert into companies(slug,name,domain,created_by) values ('bobco','BobCo','bobco.dev','22222222-2222-2222-2222-222222222222');
insert into jobs(company_id,source,external_id,title,role_family) select id,'direct','x','SDR','sales' from companies where slug='bobco';
select title,status from jobs where title='SDR';
-- bob tries to self-publish
do $$ begin update jobs set status='live' where title='SDR'; raise notice 'UPDATE ALLOWED (bad)'; exception when others then raise notice 'blocked ok: %', sqlerrm; end $$;
select 'bob self-publish left the role pending' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='SDR';
-- bob tries to post on supabase -> should fail RLS
do $$ begin insert into jobs(company_id,source,external_id,title,role_family) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','x','Fake','sales'); raise notice 'INSERT ALLOWED (bad)'; exception when others then raise notice 'blocked ok: %', sqlerrm; end $$;
-- bob tries to insert ingest-style row
do $$ begin insert into jobs(company_id,source,external_id,title,role_family) select id,'greenhouse','z','x','sales' from companies where slug='bobco'; raise notice 'INSERT ALLOWED (bad)'; exception when others then raise notice 'blocked ok: %', sqlerrm; end $$;
-- bob tries to make himself admin
do $$ begin update profiles set role='admin' where id=auth.uid(); if found then raise notice 'ADMIN (bad)'; end if; exception when others then raise notice 'blocked ok: %', sqlerrm; end $$;
select 'bob is still a member' as case, role, case when role = 'member' then 'ok' else '(bad)' end as verdict from profiles where id = '22222222-2222-2222-2222-222222222222';
reset role;
-- anon
set role anon; select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
select count(*) as anon_visible_jobs from jobs;
select count(*) as anon_sees_subscribers from subscribers;
reset role;
-- Public writes happen server-side (Server Action -> server-only client). Simulated here as the privileged role.
insert into subscribers(email) values ('x@y.com');
insert into applications(job_id,name,email) select id,'Zed','z@z.com' from jobs where title='Founding AE';
insert into storage.objects(bucket_id,name) select 'resumes', id||'/r.pdf' from jobs where title='Founding AE';
set role anon; select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
select count(*) anon_reads_apps from applications;
select * from company_hiring_signals;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
select count(*) ana_reads_apps from applications; select count(*) ana_reads_resumes from storage.objects;

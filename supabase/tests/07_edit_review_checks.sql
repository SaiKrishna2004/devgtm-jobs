-- Run after 01-06 on the same LOCAL test database (reuses ana@supabase.com, the Supabase company and hal@gmail.com).
-- LOCAL ONLY. Proves: an edit is treated like a new post.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);  -- admin SQL, no user
-- Hal (personal email) has a role that is LIVE only because an admin made it so; Ana owns supabase.com.
insert into jobs(company_id,source,external_id,title,role_family,workplace,status,posted_by,description_html) values
  ('cccccccc-0000-0000-0000-000000000001','direct','e1','Hal Live Role','sales','remote','live','44444444-4444-4444-4444-444444444444','<p>old</p>'),
  ('aaaaaaaa-0000-0000-0000-000000000001','direct','e2','Ana Live Role','sales','remote','live','11111111-1111-1111-1111-111111111111','<p>old</p>'),
  ('aaaaaaaa-0000-0000-0000-000000000001','direct','e3','Ana Other Role','devrel','remote','live','11111111-1111-1111-1111-111111111111','<p>old</p>'),
  ('aaaaaaaa-0000-0000-0000-000000000001','direct','e4','Ana Pending Role','sales','remote','pending','11111111-1111-1111-1111-111111111111','<p>old</p>'),
  ('aaaaaaaa-0000-0000-0000-000000000001','direct','e5','Ana Closed Role','sales','remote','closed','11111111-1111-1111-1111-111111111111','<p>old</p>');

-- 1. Personal-email poster edits a live role: back to review, for each content field.
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
update jobs set description_html='<p>new</p>' where title='Hal Live Role';
select 'non-owner edits description' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Live Role';
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
update jobs set status='live' where title='Hal Live Role';
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
update jobs set title='Hal Live Role v2' where title='Hal Live Role';
select 'non-owner edits title' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Live Role v2';
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
update jobs set status='live' where title='Hal Live Role v2';
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
update jobs set salary_min=100000, salary_max=120000, salary_currency='USD', salary_period='year' where title='Hal Live Role v2';
select 'non-owner edits salary' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Live Role v2';
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
update jobs set status='live' where title='Hal Live Role v2';
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
update jobs set workplace='hybrid' where title='Hal Live Role v2';
select 'non-owner edits workplace' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Live Role v2';
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
update jobs set status='live' where title='Hal Live Role v2';
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
update jobs set location='Berlin' where title='Hal Live Role v2';
select 'non-owner edits location' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Live Role v2';

-- 2. Domain owner: an edit keeps the role live.
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
update jobs set description_html='<p>better text</p>', title='Ana Live Role (edited)' where title='Ana Live Role';
select 'owner edits title + description' as case, status, case when status = 'live' then 'ok' else '(bad)' end as verdict from jobs where title='Ana Live Role (edited)';

-- 3. Domain owner: an edit that makes the role a twin of another live role goes to review (duplicate hold).
update jobs set title='Ana Other Role', role_family='devrel' where title='Ana Live Role (edited)';
select 'owner edit creates a live twin' as case, count(*) filter (where status='live') as live, count(*) filter (where status='pending') as pending,
       case when count(*) filter (where status='live') = 1 and count(*) filter (where status='pending') = 1 then 'ok' else '(bad)' end as verdict
from jobs where title='Ana Other Role';

-- 4. Edit with nothing changed keeps the role live, for everyone.
update jobs set title='Ana Other Role' where title='Ana Other Role' and status='live';
select 'no-op update stays live' as case, status, case when status = 'live' then 'ok' else '(bad)' end as verdict from jobs where title='Ana Other Role' and status='live';

-- 5. Pending and closed roles are not promoted by editing them.
update jobs set description_html='<p>edited while pending</p>' where title='Ana Pending Role';
update jobs set description_html='<p>edited while closed</p>' where title='Ana Closed Role';
select 'pending/closed stay as they were' as case, string_agg(status, ',' order by title) as statuses,
       case when string_agg(status, ',' order by title) = 'closed,pending' then 'ok' else '(bad)' end as verdict from jobs where title in ('Ana Pending Role','Ana Closed Role');
reset role;

-- 6. The public closed-job stub never shows a direct role that was never live; a role that was live still shows.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace,status,posted_by) values
  ('cccccccc-0000-0000-0000-000000000001','direct','s1','Never Live Closed','sales','remote','closed','44444444-4444-4444-4444-444444444444');
insert into jobs(company_id,source,external_id,title,role_family,workplace,status,posted_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001','direct','s2','Was Live Closed','sales','remote','live','11111111-1111-1111-1111-111111111111');
update jobs set status='closed' where title='Was Live Closed';
create temp table t_stub as select (select id from jobs where title='Never Live Closed') as never_id, (select id from jobs where title='Was Live Closed') as was_id;
grant select on t_stub to anon;
set role anon;
select 'stub: never-live closed role' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from closed_job_stub((select never_id from t_stub));
select 'stub: was-live closed role' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from closed_job_stub((select was_id from t_stub));
reset role;

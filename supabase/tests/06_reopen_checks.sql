-- Run after 01-05 on the same LOCAL test database (reuses ana@supabase.com and the Supabase company).
-- LOCAL ONLY. Proves: the database decides where a reopened role lands.
reset role;
insert into auth.users(id,email) values ('44444444-4444-4444-4444-444444444444','hal@gmail.com') on conflict do nothing;
insert into companies(id,slug,name,domain,created_by) values ('cccccccc-0000-0000-0000-000000000001','halco','HalCo','halco.dev','44444444-4444-4444-4444-444444444444');
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- 1. Gmail user: new company -> pending. Close, then ask to reopen as 'live' and as 'pending': both land on pending.
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('cccccccc-0000-0000-0000-000000000001','direct','x','Hal Role','sales','remote');
update jobs set status='closed', closed_at=now() where title='Hal Role';
update jobs set status='live' where title='Hal Role';
select 'never-live role, reopen asked as live' as case, status, closed_at is null as closed_at_cleared, first_live_at is null as never_live,
       case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Role';
update jobs set status='closed', closed_at=now() where title='Hal Role';
update jobs set status='pending' where title='Hal Role';
select 'never-live role, reopen asked as pending' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Role';

-- 2. Work-domain user: live role -> closed -> reopen returns to live (database decides), first_live_at kept.
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','x','Reopen Me','sales','remote');
select 'ana posts' as case, status, first_live_at is not null as stamped, case when status = 'live' then 'ok' else '(bad)' end as verdict from jobs where title='Reopen Me';
update jobs set status='closed', closed_at=now() where title='Reopen Me';
update jobs set status='pending' where title='Reopen Me';
select 'was live, reopen asked as pending' as case, status, closed_at is null as closed_at_cleared, case when status = 'live' then 'ok' else '(bad)' end as verdict from jobs where title='Reopen Me';

-- 3. A role held as a duplicate never went live, so it cannot reopen as live.
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','x','Reopen Me','sales','remote');
select 'duplicate post is held' as case, count(*) filter (where status='pending') as pending, case when count(*) filter (where status='pending') = 1 then 'ok' else '(bad)' end as verdict from jobs where title='Reopen Me';
update jobs set status='closed', closed_at=now() where title='Reopen Me' and status='pending';
update jobs set status='live' where title='Reopen Me' and status='closed';
select 'held duplicate, reopened' as case, count(*) filter (where status='live') as live, count(*) filter (where status='pending') as pending,
       case when count(*) filter (where status='live') = 1 and count(*) filter (where status='pending') = 1 then 'ok' else '(bad)' end as verdict from jobs where title='Reopen Me';

-- 4. A live job whose twin went live meanwhile reopens to pending (no two live copies).
update jobs set status='closed', closed_at=now() where title='Reopen Me' and status='live';
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace,status) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','twin','Reopen Me','sales','remote','live');
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
update jobs set status='pending' where title='Reopen Me' and external_id <> 'twin' and status='closed' and first_live_at is not null;
select 'reopen while a live twin exists' as case, count(*) filter (where status='live') as live, case when count(*) filter (where status='live') = 1 then 'ok' else '(bad)' end as verdict from jobs where title='Reopen Me';

-- 5. A rejected role stays rejected, whatever the poster asks.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);  -- admin SQL, no user
update jobs set status='rejected' where title='Hal Role';
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
update jobs set status='pending' where title='Hal Role';
update jobs set status='live' where title='Hal Role';
select 'rejected stays rejected' as case, status, case when status = 'rejected' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Role';

-- 6. Nobody can reopen someone else's role (RLS: zero rows touched). Zero rows alone is not proof, so the rows are snapshotted first and compared after.
reset role;
create temp table snap6 as select id, status from jobs where title='Reopen Me';
set role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false), set_config('request.jwt.claims','{"email":"bob@gmail.com"}',false);
with u as (update jobs set status='pending' where title='Reopen Me' and status='closed' returning 1) select 'bob reopens ana''s role' as case, count(*) as rows_touched, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from u;
reset role;
select 'ana''s role rows unchanged after bob''s attempt' as case, count(*) as rows, case when count(*) > 0 and bool_and(j.status is not distinct from sn.status) then 'ok' else '(bad)' end as verdict from snap6 sn left join jobs j on j.id = sn.id;

-- 7. A poster cannot dodge the guard by changing source in the same update (found by the security review).
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false), set_config('request.jwt.claims','{"email":"hal@gmail.com"}',false);
do $$ begin update jobs set source='greenhouse', status='live' where title='Hal Role'; exception when others then null; end $$;
select 'rejected role, PATCH source + status' as case, status, source, case when status = 'rejected' and source = 'direct' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Role';
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('cccccccc-0000-0000-0000-000000000001','direct','x','Hal Second','sales','remote');
do $$ begin update jobs set source='lever', status='live' where title='Hal Second'; exception when others then null; end $$;  -- refused or ignored, either way it must not go live
select 'pending role, PATCH source + status' as case, status, source, case when status = 'pending' and source = 'direct' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Second';

-- 8. first_live_at cannot be forged on insert or update.
insert into jobs(company_id,source,external_id,title,role_family,workplace,first_live_at) values ('cccccccc-0000-0000-0000-000000000001','direct','x','Hal Forged','sales','remote', now());
update jobs set status='closed', closed_at=now() where title='Hal Forged';
update jobs set status='pending', first_live_at=now() where title='Hal Forged';
select 'forged first_live_at' as case, status, first_live_at is null as still_null, case when first_live_at is null and status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title='Hal Forged';
reset role;

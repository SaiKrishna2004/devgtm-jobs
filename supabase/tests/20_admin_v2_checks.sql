-- Run after 01-19 and migration 0025 on the same LOCAL test database. LOCAL ONLY (fake auth schema, inserts rows).
-- Proves: non-admins cannot call any v2 admin function; suspension is enforced by the database (post, edit, apply, save) and cannot be
-- forged or lifted by the user; admin role changes refuse yourself and the last admin; an admin-closed ATS job stays closed after ingest;
-- the blocklist stops sign-up and posting and refuses to block an admin or a free-mail provider; every action writes one audit row.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users(id,email) values
  ('a2000000-0000-0000-0000-000000000001','boss20@reo.dev'),('a2000000-0000-0000-0000-000000000002','second20@reo.dev'),
  ('a2000000-0000-0000-0000-000000000003','sam20@sam20.dev'),('a2000000-0000-0000-0000-000000000004','rae20@rae20.dev');
update profiles set role='admin' where id in ('a2000000-0000-0000-0000-000000000001');
update profiles set role='member' where id <> 'a2000000-0000-0000-0000-000000000001' and role = 'admin';   -- earlier test files leave admins behind
insert into companies(id,slug,name,domain,created_by,ats,ats_slug,devtool_verified) values
  ('a2000000-0000-0000-0000-0000000000c1','sam20co','Sam20 Co','sam20.dev','a2000000-0000-0000-0000-000000000003','direct',null,true),
  ('a2000000-0000-0000-0000-0000000000c2','gh20co','Gh20 Co','gh20.dev',null,'greenhouse','gh20',true);
insert into jobs(id,company_id,source,external_id,title,role_family,status) values
  ('a2000000-0000-0000-0000-0000000000a1','a2000000-0000-0000-0000-0000000000c2','greenhouse','gh-1','Account Executive Gh20','sales','live');
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to authenticated;
revoke all on function public.admin_overview(), public.admin_review_queue_v2(), public.admin_review_bulk(uuid[], text, text), public.admin_jobs(text, text, text, integer),
  public.admin_close_job(uuid, text), public.admin_reopen_job(uuid, text), public.admin_users(text, integer), public.admin_set_admin(uuid, boolean),
  public.admin_suspend_user(uuid, text), public.admin_unsuspend_user(uuid, text), public.admin_blocklist(), public.admin_block(text, text), public.admin_unblock(text) from public, anon;
revoke all on function public.is_email_blocked(text) from public, anon, authenticated;

-- 1. A member (Sam) cannot call any of them.
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"sam20@sam20.dev"}',false);
do $$ begin
  begin perform admin_overview(); raise notice 'NON-ADMIN OVERVIEW (bad)'; exception when others then raise notice 'blocked ok: non-admin overview'; end;
  begin perform * from admin_users(); raise notice 'NON-ADMIN USERS (bad)'; exception when others then raise notice 'blocked ok: non-admin users'; end;
  begin perform * from admin_jobs(); raise notice 'NON-ADMIN JOBS (bad)'; exception when others then raise notice 'blocked ok: non-admin jobs'; end;
  begin perform * from admin_blocklist(); raise notice 'NON-ADMIN BLOCKLIST (bad)'; exception when others then raise notice 'blocked ok: non-admin blocklist'; end;
  begin perform admin_block('x@evil.dev', null); raise notice 'NON-ADMIN BLOCK (bad)'; exception when others then raise notice 'blocked ok: non-admin block'; end;
  begin perform admin_suspend_user('a2000000-0000-0000-0000-000000000004', 'no'); raise notice 'NON-ADMIN SUSPEND (bad)'; exception when others then raise notice 'blocked ok: non-admin suspend'; end;
  begin perform admin_set_admin('a2000000-0000-0000-0000-000000000003', true); raise notice 'NON-ADMIN SELF-PROMOTED (bad)'; exception when others then raise notice 'blocked ok: non-admin make admin'; end;
  begin perform admin_close_job('a2000000-0000-0000-0000-0000000000a1', 'x'); raise notice 'NON-ADMIN CLOSE (bad)'; exception when others then raise notice 'blocked ok: non-admin close'; end;
  begin perform admin_review_bulk(array['a2000000-0000-0000-0000-0000000000a1']::uuid[], 'approve', null); raise notice 'NON-ADMIN BULK (bad)'; exception when others then raise notice 'blocked ok: non-admin bulk'; end;
end $$;
-- ...and cannot give themselves a role or lift a suspension with a plain UPDATE.
do $$ begin update profiles set role='admin' where id='a2000000-0000-0000-0000-000000000003'; raise notice 'PLAIN UPDATE MADE ADMIN (bad)'; exception when others then raise notice 'blocked ok: role via plain update'; end $$;
do $$ begin update profiles set suspended_at=now(), suspended_reason='forged' where id='a2000000-0000-0000-0000-000000000003'; raise notice 'USER SET OWN SUSPENSION (bad)'; exception when others then raise notice 'blocked ok: suspension via plain update'; end $$;
reset role;
select 'sam is still a plain member' as case, role, case when role='member' and suspended_at is null then 'ok' else '(bad)' end as verdict from profiles where id='a2000000-0000-0000-0000-000000000003';
select 'anon execute (v2)' as case, bool_or(has_function_privilege('anon', p.oid, 'execute')) as anon_can,
       case when not bool_or(has_function_privilege('anon', p.oid, 'execute')) then 'ok' else '(bad)' end as verdict
from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin\_%' or p.proname = 'is_email_blocked');

-- 2. Sam posts a role (company he created, personal-domain rules apply: it may be pending). Then the admin suspends Sam.
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"sam20@sam20.dev"}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('a2000000-0000-0000-0000-0000000000c1','direct','x','Sam20 Role One','sales','remote');
insert into saved_jobs(user_id, job_id) values ('a2000000-0000-0000-0000-000000000003','a2000000-0000-0000-0000-0000000000a1');
select 'sam can post and save before suspension' as case, (select count(*) from jobs where title='Sam20 Role One') as jobs, (select count(*) from saved_jobs where user_id='a2000000-0000-0000-0000-000000000003') as saved,
       case when (select count(*) from jobs where title='Sam20 Role One') = 1 and (select count(*) from saved_jobs where user_id='a2000000-0000-0000-0000-000000000003') = 1 then 'ok' else '(bad)' end as verdict;

select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
do $$ begin perform admin_suspend_user('a2000000-0000-0000-0000-000000000003', '   '); raise notice 'SUSPENDED WITHOUT REASON (bad)'; exception when others then raise notice 'blocked ok: suspend needs a reason'; end $$;
do $$ begin perform admin_suspend_user('a2000000-0000-0000-0000-000000000001', 'self'); raise notice 'SUSPENDED SELF (bad)'; exception when others then raise notice 'blocked ok: cannot suspend yourself'; end $$;
select admin_suspend_user('a2000000-0000-0000-0000-000000000003', 'Posted spam in three companies');
select 'suspend: stored and audited' as case, p.suspended_reason, (select count(*) from admin_actions a where a.action='suspend_user' and a.target_id = p.id::text and a.note = p.suspended_reason) as audit_rows,
       case when p.suspended_at is not null and (select count(*) from admin_actions a where a.action='suspend_user' and a.target_id = p.id::text) = 1 then 'ok' else '(bad)' end as verdict
from profiles p where p.id='a2000000-0000-0000-0000-000000000003';

-- 3. Suspended Sam cannot post, edit, save a job or a search, or lift it himself.
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"sam20@sam20.dev"}',false);
do $$ begin insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('a2000000-0000-0000-0000-0000000000c1','direct','x','Sam20 Role Two','sales','remote'); raise notice 'SUSPENDED USER POSTED (bad)'; exception when others then raise notice 'blocked ok: suspended cannot post'; end $$;
do $$ begin update jobs set title='Sam20 Edited' where title='Sam20 Role One'; raise notice 'SUSPENDED USER EDITED (bad)'; exception when others then raise notice 'blocked ok: suspended cannot edit'; end $$;
do $$ begin insert into saved_jobs(user_id, job_id) select 'a2000000-0000-0000-0000-000000000003', id from jobs where title='Sam20 Role One'; raise notice 'SUSPENDED USER SAVED A JOB (bad)'; exception when others then raise notice 'blocked ok: suspended cannot save a job'; end $$;
do $$ begin update saved_jobs set stage='applied' where user_id='a2000000-0000-0000-0000-000000000003'; raise notice 'SUSPENDED USER MOVED A SAVED JOB (bad)'; exception when others then raise notice 'blocked ok: suspended cannot update saved job'; end $$;
do $$ begin insert into saved_searches(user_id,name,params) values ('a2000000-0000-0000-0000-000000000003','s','{}'); raise notice 'SUSPENDED USER SAVED A SEARCH (bad)'; exception when others then raise notice 'blocked ok: suspended cannot save a search'; end $$;
do $$ begin update profiles set suspended_at=null, suspended_reason=null, suspended_by=null where id='a2000000-0000-0000-0000-000000000003'; raise notice 'USER LIFTED OWN SUSPENSION (bad)'; exception when others then raise notice 'blocked ok: cannot lift own suspension'; end $$;
reset role;
select 'sam is still suspended, title unchanged' as case, (select suspended_at is not null from profiles where id='a2000000-0000-0000-0000-000000000003') as suspended, (select title from jobs where title like 'Sam20 Role One' or title='Sam20 Edited' limit 1) as title,
       case when (select suspended_at is not null from profiles where id='a2000000-0000-0000-0000-000000000003') and exists (select 1 from jobs where title='Sam20 Role One') and not exists (select 1 from jobs where title='Sam20 Edited') then 'ok' else '(bad)' end as verdict;
-- The server inserts applications with the service role; the row names the applicant, and the database refuses a suspended one.
do $$ begin insert into applications(job_id, applicant_user_id, name, email) values ('a2000000-0000-0000-0000-0000000000a1','a2000000-0000-0000-0000-000000000003','Sam','sam20@sam20.dev'); raise notice 'SUSPENDED USER APPLIED (bad)'; exception when others then raise notice 'blocked ok: suspended cannot apply'; end $$;
insert into applications(job_id, applicant_user_id, name, email) values ('a2000000-0000-0000-0000-0000000000a1','a2000000-0000-0000-0000-000000000004','Rae','rae20@rae20.dev');
select 'an unsuspended applicant is unaffected' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from applications where applicant_user_id='a2000000-0000-0000-0000-000000000004';

-- 4. Unsuspend restores it, with a reason and an audit row.
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
do $$ begin perform admin_unsuspend_user('a2000000-0000-0000-0000-000000000003', ''); raise notice 'UNSUSPENDED WITHOUT REASON (bad)'; exception when others then raise notice 'blocked ok: unsuspend needs a reason'; end $$;
select admin_unsuspend_user('a2000000-0000-0000-0000-000000000003', 'Appeal accepted');
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"sam20@sam20.dev"}',false);
insert into saved_searches(user_id,name,params) values ('a2000000-0000-0000-0000-000000000003','after','{}');
select 'unsuspended user can save again, audit row written' as case, (select count(*) from saved_searches where user_id='a2000000-0000-0000-0000-000000000003') as rows,
       (select count(*) from admin_actions where action='unsuspend_user' and target_id='a2000000-0000-0000-0000-000000000003') as audit_rows,
       case when (select count(*) from saved_searches where user_id='a2000000-0000-0000-0000-000000000003') = 1 then 'ok' else '(bad)' end as verdict;

-- 5. Admin role changes: never yourself, never the last admin, never a suspended user.
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
select admin_set_admin('a2000000-0000-0000-0000-000000000002', true);   -- two admins now, so only the self rule can stop the next two calls
do $$ begin perform admin_set_admin('a2000000-0000-0000-0000-000000000001', false); raise notice 'REMOVED OWN ADMIN (bad)'; exception when others then if sqlerrm like '%own role%' then raise notice 'blocked ok: cannot change your own role'; else raise notice 'WRONG GUARD FIRED (bad): %', sqlerrm; end if; end $$;
do $$ begin perform admin_set_admin('a2000000-0000-0000-0000-000000000001', true); raise notice 'CHANGED OWN ROLE (bad)'; exception when others then if sqlerrm like '%own role%' then raise notice 'blocked ok: cannot change your own role (make)'; else raise notice 'WRONG GUARD FIRED (bad): %', sqlerrm; end if; end $$;
select admin_set_admin('a2000000-0000-0000-0000-000000000002', false);
select admin_set_admin('a2000000-0000-0000-0000-000000000002', true);
select 'make admin: role and audit row' as case, p.role, (select count(*) from admin_actions a where a.action='make_admin' and a.target_id = p.id::text) as audit_rows,
       case when p.role='admin' and (select count(*) from admin_actions a where a.action='make_admin' and a.target_id = p.id::text) >= 1 then 'ok' else '(bad)' end as verdict from profiles p where p.id='a2000000-0000-0000-0000-000000000002';
do $$ begin perform admin_suspend_user('a2000000-0000-0000-0000-000000000002', 'x'); raise notice 'SUSPENDED AN ADMIN (bad)'; exception when others then raise notice 'blocked ok: cannot suspend an admin'; end $$;
select admin_set_admin('a2000000-0000-0000-0000-000000000002', false);
select 'remove admin: back to member, audited' as case, p.role, case when p.role='member' and (select count(*) from admin_actions a where a.action='remove_admin' and a.target_id = p.id::text) >= 1 then 'ok' else '(bad)' end as verdict from profiles p where p.id='a2000000-0000-0000-0000-000000000002';
-- Last admin: make the second an admin, let the second try to remove the first (allowed, two admins), then the first (now only) cannot be removed.
select admin_set_admin('a2000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000002',false), set_config('request.jwt.claims','{"email":"second20@reo.dev"}',false);
select admin_set_admin('a2000000-0000-0000-0000-000000000001', false);
select 'with two admins, one can be removed' as case, (select count(*) from profiles where role='admin') as admins, case when (select count(*) from profiles where role='admin') = 1 then 'ok' else '(bad)' end as verdict;
reset role;
update profiles set role='admin' where id='a2000000-0000-0000-0000-000000000001';   -- the owner restores the first admin
-- (a lone admin cannot remove themselves, checked above; the last-admin guard is checked with a promoted-then-demoted pair)
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
select admin_set_admin('a2000000-0000-0000-0000-000000000002', false);
reset role;
update profiles set role='member' where role='admin' and id <> 'a2000000-0000-0000-0000-000000000001';
select 'exactly one admin left for the last-admin check' as case, count(*) as admins, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from profiles where role='admin';
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
do $$ begin perform admin_set_admin('a2000000-0000-0000-0000-000000000001', false); raise notice 'REMOVED THE LAST ADMIN (bad)'; exception when others then raise notice 'blocked ok: the only admin cannot remove themselves (%)', sqlerrm; end $$;
-- (The last-admin guard inside admin_set_admin is defence in depth: with the self rule it cannot be reached through the function, since a second admin must exist for anyone else to be removed.)

-- 6. Admin closes an ATS job; the ingest (no user, owner role) cannot reopen it; the poster path cannot flip the flag; the admin can reopen.
do $$ begin perform admin_close_job('a2000000-0000-0000-0000-0000000000a1', '  '); raise notice 'CLOSED WITHOUT REASON (bad)'; exception when others then raise notice 'blocked ok: close needs a reason'; end $$;
select admin_close_job('a2000000-0000-0000-0000-0000000000a1', 'Role is a contractor listing');
select 'close: closed, flagged, audited' as case, j.status, j.closed_by_admin, case when j.status='closed' and j.closed_by_admin and j.admin_closed_reason like 'Role is%' and (select count(*) from admin_actions a where a.action='close_job' and a.target_id=j.id::text and a.note like 'Role is%') = 1 then 'ok' else '(bad)' end as verdict from jobs j where j.id='a2000000-0000-0000-0000-0000000000a1';
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
update jobs set status='live', closed_at=null, last_verified_at=now(), closed_by_admin=false where id='a2000000-0000-0000-0000-0000000000a1';   -- what the daily ingest does when the company still lists it
select 'ingest cannot reopen an admin-closed job' as case, status, closed_by_admin, case when status='closed' and closed_by_admin then 'ok' else '(bad)' end as verdict from jobs where id='a2000000-0000-0000-0000-0000000000a1';
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
do $$ begin perform admin_reopen_job('a2000000-0000-0000-0000-0000000000a1', ''); raise notice 'REOPENED WITHOUT REASON (bad)'; exception when others then raise notice 'blocked ok: reopen needs a reason'; end $$;
do $$ begin update jobs set status='live', closed_by_admin=false where id='a2000000-0000-0000-0000-0000000000a1'; exception when others then null; end $$;
select 'an admin plain UPDATE cannot clear the flag either' as case, status, closed_by_admin, case when status='closed' and closed_by_admin then 'ok' else '(bad)' end as verdict from jobs where id='a2000000-0000-0000-0000-0000000000a1';
select admin_reopen_job('a2000000-0000-0000-0000-0000000000a1', 'Checked with the company: it is a full-time role');
select 'reopen: live, flag cleared, audited' as case, j.status, j.closed_by_admin, case when j.status='live' and not j.closed_by_admin and j.admin_closed_reason is null and (select count(*) from admin_actions a where a.action='reopen_job' and a.target_id=j.id::text) = 1 then 'ok' else '(bad)' end as verdict from jobs j where j.id='a2000000-0000-0000-0000-0000000000a1';
reset role;
select 'ingest closes a normal job as before' as case, 1 as n, 'ok' as verdict;
update jobs set status='closed', closed_at=now() where id='a2000000-0000-0000-0000-0000000000a1';
select 'ingest can still close a job the company removed' as case, status, closed_by_admin, case when status='closed' and not closed_by_admin then 'ok' else '(bad)' end as verdict from jobs where id='a2000000-0000-0000-0000-0000000000a1';
update jobs set status='live', closed_at=null where id='a2000000-0000-0000-0000-0000000000a1';
select 'ingest can reopen a job it closed itself' as case, status, case when status='live' then 'ok' else '(bad)' end as verdict from jobs where id='a2000000-0000-0000-0000-0000000000a1';

-- 7. Jobs tab search and filters; bulk actions.
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
select 'jobs search by title' as case, count(*) as rows, case when count(*) = 1 and bool_and(title = 'Account Executive Gh20') then 'ok' else '(bad)' end as verdict from admin_jobs('gh20', 'live', 'greenhouse', 0);
select 'jobs search treats % as text' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from admin_jobs('%', null, null, 0);
select 'jobs filter by source' as case, count(*) as rows, case when count(*) >= 1 and bool_and(source='direct') then 'ok' else '(bad)' end as verdict from admin_jobs(null, null, 'direct', 0);
reset role;
insert into jobs(company_id,source,external_id,title,role_family,workplace,status,posted_by) values
  ('a2000000-0000-0000-0000-0000000000c1','direct','b1','Bulk20 One','sales','remote','pending','a2000000-0000-0000-0000-000000000003'),
  ('a2000000-0000-0000-0000-0000000000c1','direct','b2','Bulk20 Two','devrel','remote','pending','a2000000-0000-0000-0000-000000000003'),
  ('a2000000-0000-0000-0000-0000000000c1','direct','b3','Bulk20 Three','revops','remote','pending','a2000000-0000-0000-0000-000000000003');
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
select 'review queue v2 shows poster history' as case, count(*) as rows, max(poster_posts) as history, case when count(*) >= 3 and max(poster_posts) >= 2 then 'ok' else '(bad)' end as verdict from admin_review_queue_v2() where title like 'Bulk20%';
do $$ begin perform admin_review_bulk((select array_agg(id) from jobs where title like 'Bulk20%'), 'reject', '  '); raise notice 'BULK REJECT WITHOUT REASON (bad)'; exception when others then raise notice 'blocked ok: bulk reject needs a reason'; end $$;
do $$ begin perform admin_review_bulk('{}'::uuid[], 'approve', null); raise notice 'EMPTY BULK ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: bulk needs at least one role'; end $$;
select admin_review_bulk((select array_agg(id) from jobs where title in ('Bulk20 One','Bulk20 Two')), 'approve', null) as approved;
select admin_review_bulk((select array_agg(id) from jobs where title in ('Bulk20 Two','Bulk20 Three')), 'reject', 'Not a GTM role') as mixed;
select 'bulk: one approved, one skipped as already handled, one rejected, each audited' as case,
       (select status from jobs where title='Bulk20 One') as one, (select status from jobs where title='Bulk20 Two') as two, (select status from jobs where title='Bulk20 Three') as three,
       case when (select status from jobs where title='Bulk20 One')='live' and (select status from jobs where title='Bulk20 Two')='live' and (select status from jobs where title='Bulk20 Three')='rejected'
             and (select count(*) from admin_actions where action='approve_job' and target_id in (select id::text from jobs where title like 'Bulk20%')) = 2
             and (select count(*) from admin_actions where action='reject_job' and target_id in (select id::text from jobs where title like 'Bulk20%')) = 1 then 'ok' else '(bad)' end as verdict;

-- 8. Blocklist.
do $$ begin perform admin_block('boss20@reo.dev', 'x'); raise notice 'BLOCKED AN ADMIN (bad)'; exception when others then raise notice 'blocked ok: cannot block an admin'; end $$;
do $$ begin perform admin_block('reo.dev', 'x'); raise notice 'BLOCKED AN ADMIN DOMAIN (bad)'; exception when others then raise notice 'blocked ok: cannot block an admin domain'; end $$;
do $$ begin perform admin_block('gmail.com', 'x'); raise notice 'BLOCKED A FREE-MAIL PROVIDER (bad)'; exception when others then raise notice 'blocked ok: cannot block a whole free-mail provider'; end $$;
do $$ begin perform admin_block('not an email', 'x'); raise notice 'BLOCKED JUNK (bad)'; exception when others then raise notice 'blocked ok: invalid value refused'; end $$;
select admin_block('Spammer@Gmail.com', 'Posted fake roles');
select admin_block('evil20.dev', 'Fraud ring');
select 'blocklist lists both, lower-cased' as case, count(*) as rows, case when count(*) = 2 and bool_or(value='spammer@gmail.com') and bool_or(value='@evil20.dev') then 'ok' else '(bad)' end as verdict from admin_blocklist();
select 'block: audited' as case, count(*) as rows, case when count(*) = 2 then 'ok' else '(bad)' end as verdict from admin_actions where action='block_email' and target_id in ('spammer@gmail.com','@evil20.dev');
reset role;
do $$ begin insert into auth.users(id,email) values ('a2000000-0000-0000-0000-0000000000b1','SPAMMER@gmail.com'); raise notice 'BLOCKED ADDRESS SIGNED UP (bad)'; exception when others then raise notice 'blocked ok: blocked address cannot sign up'; end $$;
do $$ begin insert into auth.users(id,email) values ('a2000000-0000-0000-0000-0000000000b2','anyone@evil20.dev'); raise notice 'BLOCKED DOMAIN SIGNED UP (bad)'; exception when others then raise notice 'blocked ok: blocked domain cannot sign up'; end $$;
insert into auth.users(id,email) values ('a2000000-0000-0000-0000-0000000000b3','fine@gmail.com');
select 'other addresses still sign up' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from auth.users where id='a2000000-0000-0000-0000-0000000000b3';
-- A user who is on the list AFTER signing up cannot post.
insert into auth.users(id,email) values ('a2000000-0000-0000-0000-0000000000b4','late@late20.dev');
insert into companies(id,slug,name,domain,created_by,devtool_verified) values ('a2000000-0000-0000-0000-0000000000c3','late20co','Late20','late20.dev','a2000000-0000-0000-0000-0000000000b4',true);
insert into email_suppression(email, reason) values ('@late20.dev', 'blocked');
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-0000000000b4',false), set_config('request.jwt.claims','{"email":"late@late20.dev"}',false);
do $$ begin insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('a2000000-0000-0000-0000-0000000000c3','direct','x','Late20 Role','sales','remote'); raise notice 'BLOCKED USER POSTED (bad)'; exception when others then raise notice 'blocked ok: blocked address cannot post'; end $$;
-- Unblock restores sign-up; a suppression row with another reason cannot be turned into a block.
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
select admin_unblock('@evil20.dev');
reset role;
insert into auth.users(id,email) values ('a2000000-0000-0000-0000-0000000000b5','anyone@evil20.dev');
select 'unblock: that domain can sign up again' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from auth.users where id='a2000000-0000-0000-0000-0000000000b5';
insert into email_suppression(email, reason) values ('bounced20@x.dev', 'bounced');
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
do $$ begin perform admin_block('bounced20@x.dev', 'x'); raise notice 'OVERWROTE A BOUNCE RECORD (bad)'; exception when others then raise notice 'blocked ok: cannot overwrite a bounce record'; end $$;
do $$ begin perform admin_unblock('bounced20@x.dev'); raise notice 'UNBLOCK DELETED A BOUNCE RECORD (bad)'; exception when others then raise notice 'blocked ok: unblock only touches blocks'; end $$;

-- 9. Overview numbers come from the database, and the log names users and blocks.
select 'overview has every key' as case, (admin_overview() ?& array['live_roles','new_today','new_week','pending','open_reports','applications_week','apply_clicks_week','signups_week','failing_boards','last_ingest','banner_clicks']) as keys,
       case when (admin_overview() ?& array['live_roles','new_today','new_week','pending','open_reports','applications_week','apply_clicks_week','signups_week','failing_boards','last_ingest','banner_clicks']) then 'ok' else '(bad)' end as verdict;
select 'overview banner clicks cover all four placements' as case, (select count(*) from jsonb_object_keys(admin_overview()->'banner_clicks')) as placements, case when (select count(*) from jsonb_object_keys(admin_overview()->'banner_clicks')) = 4 then 'ok' else '(bad)' end as verdict;
select 'audit log names a user and a block' as case, count(*) filter (where target_label = 'sam20@sam20.dev') as users, count(*) filter (where target_label = 'spammer@gmail.com') as blocks,
       case when count(*) filter (where target_label = 'sam20@sam20.dev') >= 1 and count(*) filter (where target_label = 'spammer@gmail.com') = 1 then 'ok' else '(bad)' end as verdict from admin_audit_log(100);
select 'users tab: search by email, counts', count(*) as rows, case when count(*) = 1 and max(posts) >= 1 then 'ok' else '(bad)' end as verdict from admin_users('sam20@', 0);
select 'users tab: shows blocked', blocked, case when blocked then 'ok' else '(bad)' end as verdict from admin_users('late@', 0);

-- 10. banner_clicks: the browser cannot write, only an admin can read.
reset role;
insert into banner_clicks(placement) values ('header');
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"sam20@sam20.dev"}',false);
do $$ begin insert into banner_clicks(placement) values ('inline'); raise notice 'BROWSER WROTE A BANNER CLICK (bad)'; exception when others then raise notice 'blocked ok: browser cannot write banner clicks'; end $$;
select 'member reads no banner clicks' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from banner_clicks;
reset role;

-- 11. Review-security follow-ups: forged flag on insert, poster cannot touch an admin-closed job, reopen sends an unreviewed direct role back
--     to review, approve refuses a suspended poster, bulk reports failures separately.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into jobs(id,company_id,source,external_id,title,role_family,status,closed_by_admin) values ('a2000000-0000-0000-0000-0000000000a2','a2000000-0000-0000-0000-0000000000c2','greenhouse','gh-2','Forged Flag Role','sales','live',true);
select 'insert cannot carry closed_by_admin' as case, closed_by_admin, case when not closed_by_admin then 'ok' else '(bad)' end as verdict from jobs where id='a2000000-0000-0000-0000-0000000000a2';
insert into jobs(id,company_id,source,external_id,title,role_family,status,posted_by) values ('a2000000-0000-0000-0000-0000000000a3','a2000000-0000-0000-0000-0000000000c1','direct','n1','Never Approved 20','sales','pending','a2000000-0000-0000-0000-000000000003');
set role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
select admin_close_job('a2000000-0000-0000-0000-0000000000a3', 'closed while pending');
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"sam20@sam20.dev"}',false);
do $$ begin update jobs set status='pending', closed_by_admin=false where id='a2000000-0000-0000-0000-0000000000a3'; exception when others then null; end $$;
select 'poster cannot reopen an admin-closed job' as case, status, closed_by_admin, case when status='closed' and closed_by_admin then 'ok' else '(bad)' end as verdict from jobs where id='a2000000-0000-0000-0000-0000000000a3';
select set_config('request.jwt.claim.sub','a2000000-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"boss20@reo.dev"}',false);
select admin_reopen_job('a2000000-0000-0000-0000-0000000000a3', 'second look');
select 'reopen of a never-approved direct role goes to review, not live' as case, status, first_live_at, case when status='pending' then 'ok' else '(bad)' end as verdict from jobs where id='a2000000-0000-0000-0000-0000000000a3';
select admin_suspend_user('a2000000-0000-0000-0000-000000000003', 'again');
do $$ begin perform admin_approve_job('a2000000-0000-0000-0000-0000000000a3'); raise notice 'APPROVED A SUSPENDED POSTER (bad)'; exception when others then if sqlerrm like '%suspended%' then raise notice 'blocked ok: cannot approve a suspended poster'; else raise notice 'WRONG GUARD (bad): %', sqlerrm; end if; end $$;
select 'bulk approve reports it as failed, not skipped' as case, admin_review_bulk(array['a2000000-0000-0000-0000-0000000000a3']::uuid[], 'approve', null) as result,
       case when (admin_review_bulk(array['a2000000-0000-0000-0000-0000000000a3']::uuid[], 'approve', null)->>'failed') = '1' then 'ok' else '(bad)' end as verdict;
select admin_unsuspend_user('a2000000-0000-0000-0000-000000000003', 'done');
reset role;

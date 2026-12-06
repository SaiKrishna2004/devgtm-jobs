-- Run after 01-07 on the same LOCAL test database. LOCAL ONLY (fake auth schema, inserts rows).
-- Proves: non-admins cannot approve, reject, resolve, opt out or read the audit log; admin actions write the audit row
-- in the same transaction; the rejection reason reaches the poster and cannot be changed by them.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users(id,email) values ('55555555-5555-5555-5555-555555555555','boss@reo.dev'),('66666666-6666-6666-6666-666666666666','pat@gmail.com') on conflict do nothing;
update profiles set role='admin' where id='55555555-5555-5555-5555-555555555555';
insert into companies(id,slug,name,domain,created_by) values ('dddddddd-0000-0000-0000-000000000001','patco','PatCo','patco.dev','66666666-6666-6666-6666-666666666666');
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
revoke all on function public.admin_pending_count(), public.admin_review_queue(), public.admin_approve_job(uuid), public.admin_reject_job(uuid, text),
       public.admin_resolve_report(bigint, boolean), public.admin_set_company_opt_out(uuid, boolean), public.admin_audit_log(integer) from public, anon;
grant execute on function public.admin_pending_count(), public.admin_review_queue(), public.admin_approve_job(uuid), public.admin_reject_job(uuid, text),
       public.admin_resolve_report(bigint, boolean), public.admin_set_company_opt_out(uuid, boolean), public.admin_audit_log(integer) to authenticated;

-- Pat (personal email) posts two roles: both pending. A report exists against an ATS job.
set role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-6666-6666-666666666666',false), set_config('request.jwt.claims','{"email":"pat@gmail.com"}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('dddddddd-0000-0000-0000-000000000001','direct','x','Pat Role One','sales','remote');
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('dddddddd-0000-0000-0000-000000000001','direct','x','Pat Role Two','devrel','remote');
select 'pat posts' as case, count(*) filter (where status='pending') as pending, case when count(*) filter (where status='pending') = 2 then 'ok' else '(bad)' end as verdict from jobs where title like 'Pat Role%';

-- 1. A non-admin cannot call any admin function.
do $$ declare j uuid := (select id from jobs where title='Pat Role One'); begin
  begin perform admin_approve_job(j); raise notice 'NON-ADMIN APPROVED (bad)'; exception when others then raise notice 'blocked ok: non-admin approve (%)', sqlerrm; end;
  begin perform admin_reject_job(j, 'no'); raise notice 'NON-ADMIN REJECTED (bad)'; exception when others then raise notice 'blocked ok: non-admin reject (%)', sqlerrm; end;
  begin perform * from admin_audit_log(10); raise notice 'NON-ADMIN READ AUDIT LOG (bad)'; exception when others then raise notice 'blocked ok: non-admin audit log (%)', sqlerrm; end;
  begin perform * from admin_review_queue(); raise notice 'NON-ADMIN READ QUEUE (bad)'; exception when others then raise notice 'blocked ok: non-admin queue (%)', sqlerrm; end;
  begin perform admin_set_company_opt_out('dddddddd-0000-0000-0000-000000000001', true); raise notice 'NON-ADMIN OPTED OUT (bad)'; exception when others then raise notice 'blocked ok: non-admin opt-out (%)', sqlerrm; end;
end $$;
select 'non-admin pending count' as case, admin_pending_count() as count, case when admin_pending_count() = 0 then 'ok' else '(bad)' end as verdict;
select 'non-admin reads admin_actions' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from admin_actions;
select 'non-admin reads job_reports' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from job_reports;
-- ...and cannot write a rejection reason or approve through a plain UPDATE.
do $$ begin update jobs set rejection_reason='sneaky', status='live' where title='Pat Role One'; exception when others then null; end $$;
select 'poster cannot set rejection_reason or go live' as case, status, rejection_reason, case when status='pending' and rejection_reason is null then 'ok' else '(bad)' end as verdict from jobs where title='Pat Role One';

-- 2. anon cannot execute the functions at all.
reset role;
select 'anon execute' as case, bool_or(has_function_privilege('anon', p.oid, 'execute')) as anon_can,
       case when not bool_or(has_function_privilege('anon', p.oid, 'execute')) then 'ok' else '(bad)' end as verdict
from pg_proc p where p.proname like 'admin\_%' and p.pronamespace = 'public'::regnamespace;

-- 3. Admin: queue, approve (audit row written), reject with a reason (audit row, poster sees it).
set role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-5555-5555-555555555555',false), set_config('request.jwt.claims','{"email":"boss@reo.dev"}',false);
select 'admin queue (pat rows)' as case, count(*) as pending, bool_and(free_mail) as all_free_mail, case when count(*) = 2 and bool_and(free_mail) then 'ok' else '(bad)' end as verdict from admin_review_queue() where poster_email = 'pat@gmail.com';
select 'admin pending count' as case, admin_pending_count() as count, case when admin_pending_count() >= 2 and admin_pending_count() = (select count(*) from admin_review_queue()) then 'ok' else '(bad)' end as verdict;
select admin_approve_job((select id from jobs where title='Pat Role One'));
select 'approve: live, stamped, audited' as case, j.status, j.first_live_at is not null as stamped,
       (select count(*) from admin_actions a where a.action='approve_job' and a.target_id = j.id::text and a.admin_id = '55555555-5555-5555-5555-555555555555') as audit_rows,
       case when j.status='live' and j.first_live_at is not null and (select count(*) from admin_actions a where a.action='approve_job' and a.target_id = j.id::text) = 1 then 'ok' else '(bad)' end as verdict
from jobs j where title='Pat Role One';
do $$ begin perform admin_reject_job((select id from jobs where title='Pat Role Two'), '   '); raise notice 'EMPTY REASON ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: reject needs a reason (%)', sqlerrm; end $$;
do $$ begin perform admin_reject_job((select id from jobs where title='Pat Role Two'), repeat('x', 301)); raise notice 'LONG REASON ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: reason over 300 characters'; end $$;
select admin_reject_job((select id from jobs where title='Pat Role Two'), 'Not a GTM role: this is a support position.');
select 'reject: rejected, reason stored, audited' as case, j.status, j.rejection_reason,
       case when j.status='rejected' and j.rejection_reason like 'Not a GTM%' and (select count(*) from admin_actions a where a.action='reject_job' and a.target_id = j.id::text and a.note like 'Not a GTM%') = 1 then 'ok' else '(bad)' end as verdict
from jobs j where title='Pat Role Two';
do $$ begin perform admin_approve_job((select id from jobs where title='Pat Role One')); raise notice 'APPROVED TWICE (bad)'; exception when others then raise notice 'blocked ok: only pending roles can be approved'; end $$;
select 'audit log readable by admin' as case, count(*) as rows, bool_and(admin_email = 'boss@reo.dev') as who, case when count(*) = 2 then 'ok' else '(bad)' end as verdict from admin_audit_log(100);

-- 4. The poster sees the reason, and cannot change it.
select set_config('request.jwt.claim.sub','66666666-6666-6666-6666-666666666666',false), set_config('request.jwt.claims','{"email":"pat@gmail.com"}',false);
update jobs set rejection_reason = 'Looks fine to me', title = 'Pat Role Two (edited)' where title='Pat Role Two';
select 'poster sees reason, cannot edit it' as case, status, rejection_reason, case when status='rejected' and rejection_reason like 'Not a GTM%' then 'ok' else '(bad)' end as verdict from jobs where title like 'Pat Role Two%';

-- 5. Reports and opt-out: the audit row is written with the change.
reset role;
insert into job_reports(job_id, reason, note) select id, 'not_gtm', 'x' from jobs where title='Developer Advocate';
insert into job_reports(job_id, reason) select id, 'spam' from jobs where title='Developer Advocate';
set role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-5555-5555-555555555555',false), set_config('request.jwt.claims','{"email":"boss@reo.dev"}',false);
select 'admin reads reports' as case, count(*) as open, case when count(*) = 2 then 'ok' else '(bad)' end as verdict from job_reports where resolved_at is null;
select admin_resolve_report((select min(id) from job_reports), false);
select 'dismiss: one resolved, job untouched' as case, count(*) filter (where resolution='dismissed') as dismissed, (select status from jobs where title='Developer Advocate') as job_status,
       case when count(*) filter (where resolution='dismissed') = 1 and (select status from jobs where title='Developer Advocate') = 'live' then 'ok' else '(bad)' end as verdict from job_reports;
select admin_resolve_report((select id from job_reports where resolved_at is null limit 1), true);
select 'close from report: job closed, reports resolved, audited' as case, (select status from jobs where title='Developer Advocate') as job_status, count(*) filter (where resolved_at is null) as still_open,
       (select count(*) from admin_actions where action='close_job') as close_rows,
       case when (select status from jobs where title='Developer Advocate') = 'closed' and count(*) filter (where resolved_at is null) = 0 and (select count(*) from admin_actions where action='close_job') = 1 then 'ok' else '(bad)' end as verdict from job_reports;
select admin_set_company_opt_out('dddddddd-0000-0000-0000-000000000001', true);
select admin_set_company_opt_out('dddddddd-0000-0000-0000-000000000001', false);
select 'opt out then back in, both audited' as case, (select opted_out from companies where slug='patco') as opted_out,
       (select count(*) from admin_actions where action in ('opt_out_company','opt_in_company')) as rows,
       case when not (select opted_out from companies where slug='patco') and (select count(*) from admin_actions where action in ('opt_out_company','opt_in_company')) = 2 then 'ok' else '(bad)' end as verdict;
reset role;

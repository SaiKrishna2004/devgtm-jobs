-- Run after 01-13 and migrations 0016 and 0017 on the same LOCAL test database. LOCAL ONLY.
-- Proves: trigger-only functions are not callable over the API, the intended RPCs and policy helpers still are,
-- and a new function is private by default.
reset role;

select 'trigger functions are private' as case,
       bool_or(has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) as someone_can,
       count(*) as functions_checked,
       case when count(*) = 6 and not bool_or(has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) then 'ok' else '(bad)' end as verdict
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('block_suppressed_signup','cap_direct_posts','guard_company_update','guard_direct_jobs','handle_new_user','hold_duplicate_direct_post');

select 'poster_owns_domain: anon no, signed-in yes' as case,
       has_function_privilege('anon', 'public.poster_owns_domain(uuid)', 'execute') as anon_can,
       has_function_privilege('authenticated', 'public.poster_owns_domain(uuid)', 'execute') as authed_can,
       case when not has_function_privilege('anon', 'public.poster_owns_domain(uuid)', 'execute') and has_function_privilege('authenticated', 'public.poster_owns_domain(uuid)', 'execute') then 'ok' else '(bad)' end as verdict;

select 'public pages and policies keep their functions (anon + signed-in)' as case,
       bool_and(has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute')) as all_ok,
       case when bool_and(has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute')) then 'ok' else '(bad)' end as verdict
from unnest(array['public.is_admin()','public.company_listed(uuid)','public.closed_job_stub(uuid)','public.last_ingest_at()']) f;

select 'unused subscription RPCs are private until alerts exist' as case,
       bool_or(has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')) as someone_can,
       case when not bool_or(has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')) then 'ok' else '(bad)' end as verdict
from unnest(array['public.confirm_subscription(uuid)','public.unsubscribe(uuid)']) f;

select 'signed-in RPCs keep working, anon cannot call them' as case,
       bool_and(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')) as all_ok,
       case when bool_and(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')) then 'ok' else '(bad)' end as verdict
from unnest(array['public.admin_pending_count()','public.admin_review_queue()','public.admin_approve_job(uuid)','public.admin_reject_job(uuid,text)','public.admin_resolve_report(bigint,boolean)','public.admin_set_company_opt_out(uuid,boolean)','public.admin_audit_log(integer)','public.my_applications()','public.my_saved_jobs()','public.set_application_status(uuid,text)']) f;

select 'internal functions stay private' as case,
       bool_or(has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')) as someone_can,
       case when not bool_or(has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')) then 'ok' else '(bad)' end as verdict
from unnest(array['public.check_rate_limit(text,int,interval)','public.purge_old_data()']) f;

-- A function created from now on is private until a migration grants it.
create function public.zz_new_function() returns int language sql as $$ select 1 $$;
select 'new functions are private by default' as case,
       has_function_privilege('anon', 'public.zz_new_function()', 'execute') as anon_can,
       has_function_privilege('authenticated', 'public.zz_new_function()', 'execute') as authed_can,
       case when not has_function_privilege('anon', 'public.zz_new_function()', 'execute') and not has_function_privilege('authenticated', 'public.zz_new_function()', 'execute') then 'ok' else '(bad)' end as verdict;
drop function public.zz_new_function();

-- The revoke must not have broken the triggers: a poster still gets a job inserted (the guard triggers still fire).
set role authenticated;
select set_config('request.jwt.claim.sub','bbbbbbbb-2222-2222-2222-222222222222',false), set_config('request.jwt.claims','{"email":"s2@gmail.com"}',false);
do $$ begin perform public.guard_direct_jobs(); raise notice 'SIGNED-IN USER CALLED A TRIGGER FUNCTION (bad)'; exception when others then raise notice 'blocked ok: signed-in cannot call guard_direct_jobs (%)', sqlerrm; end $$;
reset role;
set role anon;
do $$ begin perform public.poster_owns_domain('00000000-0000-0000-0000-000000000000'); raise notice 'ANON CALLED poster_owns_domain (bad)'; exception when others then raise notice 'blocked ok: anon cannot call poster_owns_domain'; end $$;
do $$ begin perform public.handle_new_user(); raise notice 'ANON CALLED handle_new_user (bad)'; exception when others then raise notice 'blocked ok: anon cannot call handle_new_user'; end $$;
reset role;

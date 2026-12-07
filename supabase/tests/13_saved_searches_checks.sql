-- Run after 01-12 and migration 0015 on the same LOCAL test database. LOCAL ONLY.
-- Proves: own rows only (RLS), anon has no access, at most 20 per user, params must be a small JSON object, name 1..60.
reset role;
insert into auth.users(id,email) values ('aaaaaaaa-1111-1111-1111-111111111111','s1@gmail.com'),('bbbbbbbb-2222-2222-2222-222222222222','s2@gmail.com') on conflict do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"s1@gmail.com"}',false);
insert into saved_searches(user_id,name,params) values ('aaaaaaaa-1111-1111-1111-111111111111','EMEA SDR','{"family":"sales","country":"Germany"}');
select 'owner reads own search' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from saved_searches;
do $$ begin insert into saved_searches(user_id,name,params) values ('bbbbbbbb-2222-2222-2222-222222222222','impersonated','{}'); raise notice 'INSERTED FOR ANOTHER USER (bad)'; exception when others then raise notice 'blocked ok: cannot insert for another user'; end $$;

select set_config('request.jwt.claim.sub','bbbbbbbb-2222-2222-2222-222222222222',false), set_config('request.jwt.claims','{"email":"s2@gmail.com"}',false);
select 'other user sees none of it' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from saved_searches;
do $$ declare n int; begin update saved_searches set name = 'hijacked'; get diagnostics n = row_count; if n > 0 then raise notice 'UPDATED SOMEONE ELSES SEARCH (bad)'; else raise notice 'blocked ok: update touches 0 foreign rows'; end if; exception when others then raise notice 'blocked ok: update errored'; end $$;
do $$ declare n int; begin delete from saved_searches; get diagnostics n = row_count; if n > 0 then raise notice 'DELETED SOMEONE ELSES SEARCH (bad)'; else raise notice 'blocked ok: delete touches 0 foreign rows'; end if; exception when others then raise notice 'blocked ok: delete errored'; end $$;

reset role;
select 'owner row intact after the other user''s update and delete' as case, count(*) as rows, case when count(*) = 1 and bool_and(name = 'EMEA SDR' and user_id = 'aaaaaaaa-1111-1111-1111-111111111111') then 'ok' else '(bad)' end as verdict from saved_searches;
set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"s1@gmail.com"}',false);
do $$ begin update saved_searches set user_id = 'bbbbbbbb-2222-2222-2222-222222222222'; raise notice 'GAVE A SEARCH AWAY (bad)'; exception when others then raise notice 'blocked ok: cannot reassign owner'; end $$;
select 'owner unchanged after reassign attempt' as case, count(*) as rows, case when count(*) = 1 and bool_and(user_id = 'aaaaaaaa-1111-1111-1111-111111111111') then 'ok' else '(bad)' end as verdict from saved_searches;
do $$ begin insert into saved_searches(user_id,name,params) values ('aaaaaaaa-1111-1111-1111-111111111111','','{}'); raise notice 'EMPTY NAME ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: empty name'; end $$;
do $$ begin insert into saved_searches(user_id,name,params) values ('aaaaaaaa-1111-1111-1111-111111111111',repeat('x',61),'{}'); raise notice 'LONG NAME ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: name over 60'; end $$;
do $$ begin insert into saved_searches(user_id,name,params) values ('aaaaaaaa-1111-1111-1111-111111111111','arr','[1,2]'); raise notice 'ARRAY PARAMS ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: params must be an object'; end $$;
do $$ begin insert into saved_searches(user_id,name,params) values ('aaaaaaaa-1111-1111-1111-111111111111','big', jsonb_build_object('q', repeat('x',3000))); raise notice 'OVERSIZE PARAMS ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: params over 2000 bytes'; end $$;

-- 19 more fills the quota (20), the 21st is refused.
insert into saved_searches(user_id,name,params) select 'aaaaaaaa-1111-1111-1111-111111111111','s'||g,'{}' from generate_series(1,19) g;
select 'quota filled' as case, count(*) as rows, case when count(*) = 20 then 'ok' else '(bad)' end as verdict from saved_searches;
do $$ begin insert into saved_searches(user_id,name,params) values ('aaaaaaaa-1111-1111-1111-111111111111','one too many','{}'); raise notice 'OVER 20 ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: 21st search refused (%)', sqlerrm; end $$;
reset role;

set role anon;
do $$ declare n int; begin select count(*) into n from saved_searches; if n > 0 then raise notice 'ANON READ SAVED SEARCHES (bad): % rows', n; else raise notice 'blocked ok: anon sees 0 rows'; end if; exception when others then raise notice 'blocked ok: anon has no access'; end $$;
reset role;

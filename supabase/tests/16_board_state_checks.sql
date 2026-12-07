-- Run after 01-15 and migration 0020 on the same LOCAL test database. LOCAL ONLY.
-- Proves: board_state (ingest health and hashes) is admin-read only and cannot be written through the API by anyone; deleting a company
-- removes its state; the new job and company columns exist and default to NULL (so the first run after the migration does the full work).
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users(id,email) values
  ('d1d1d1d1-0000-0000-0000-000000000001','member16@gmail.com'),
  ('d3d3d3d3-0000-0000-0000-000000000003','boss16@gmail.com') on conflict do nothing;
update profiles set role = 'admin' where id = 'd3d3d3d3-0000-0000-0000-000000000003';
insert into companies(id, slug, name, domain, devtool_verified) values ('e0e0e0e0-0000-0000-0000-000000000016','state-co','State Co','state-co.dev', true) on conflict do nothing;
insert into board_state(company_id, content_hash, listing_count, last_checked_at, consecutive_failures, last_error)
  values ('e0e0e0e0-0000-0000-0000-000000000016', 'abc', 3, now(), 2, 'HTTP 503');

select 'new columns default to NULL' as case,
  (select count(*) from jobs where content_hash is not null or pay_checked_at is not null) as jobs_with_state,
  (select count(*) from companies where logo_checked_at is not null) as companies_with_state,
  case when (select count(*) from jobs where content_hash is not null or pay_checked_at is not null) = 0 and (select count(*) from companies where logo_checked_at is not null) = 0 then 'ok' else '(bad)' end as verdict;

-- A signed-in member sees nothing and writes nothing.
set role authenticated;
select set_config('request.jwt.claim.sub','d1d1d1d1-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"member16@gmail.com"}',false);
select 'member cannot read board_state' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from board_state;
do $$ begin insert into board_state(company_id) values ('e0e0e0e0-0000-0000-0000-000000000016'); raise notice 'MEMBER WROTE BOARD STATE (bad)'; exception when others then raise notice 'blocked ok: member cannot insert board_state'; end $$;
do $$ declare n int; begin update board_state set consecutive_failures = 0; get diagnostics n = row_count; if n > 0 then raise notice 'MEMBER UPDATED BOARD STATE (bad)'; else raise notice 'blocked ok: member update matches 0 board_state rows'; end if; exception when others then raise notice 'blocked ok: member cannot update board_state'; end $$;
do $$ declare n int; begin delete from board_state; get diagnostics n = row_count; if n > 0 then raise notice 'MEMBER DELETED BOARD STATE (bad)'; else raise notice 'blocked ok: member delete matches 0 board_state rows'; end if; exception when others then raise notice 'blocked ok: member cannot delete board_state'; end $$;

-- An admin reads it but still cannot write it through the API (the ingest writes with the service role).
select set_config('request.jwt.claim.sub','d3d3d3d3-0000-0000-0000-000000000003',false), set_config('request.jwt.claims','{"email":"boss16@gmail.com"}',false);
select 'admin reads board_state' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from board_state;
do $$ declare n int; begin update board_state set consecutive_failures = 0; get diagnostics n = row_count; if n > 0 then raise notice 'ADMIN UPDATED BOARD STATE (bad)'; else raise notice 'blocked ok: admin update matches 0 board_state rows'; end if; exception when others then raise notice 'blocked ok: admin cannot update board_state through the API'; end $$;

-- anon sees nothing and cannot write.
reset role;
set role anon;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
do $$ declare n int; begin begin select count(*) into n from board_state; if n > 0 then raise notice 'ANON READ BOARD STATE (bad): % rows', n; else raise notice 'blocked ok: anon sees 0 board_state rows'; end if; exception when others then raise notice 'blocked ok: anon cannot read board_state'; end; end $$;
do $$ begin insert into board_state(company_id) values ('e0e0e0e0-0000-0000-0000-000000000016'); raise notice 'ANON WROTE BOARD STATE (bad)'; exception when others then raise notice 'blocked ok: anon cannot insert board_state'; end $$;

-- Data unchanged after all the blocked writes, then cascade on company delete.
reset role;
select 'board_state unchanged after blocked writes' as case, consecutive_failures, last_error, case when consecutive_failures = 2 and last_error = 'HTTP 503' then 'ok' else '(bad)' end as verdict from board_state where company_id = 'e0e0e0e0-0000-0000-0000-000000000016';
delete from companies where id = 'e0e0e0e0-0000-0000-0000-000000000016';
select 'board_state goes with its company' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict from board_state;

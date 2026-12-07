-- Run after 01-10 and migration 0013 on the same LOCAL test database. LOCAL ONLY.
-- Proves: fx_rates is world-readable but not writable by anon or signed-in users; jobs.countries defaults to empty.
reset role;
insert into fx_rates(currency, usd_per, rate_date) values ('EUR', 1.16, '2026-12-07');

set role anon;
select 'anon reads fx rates' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from fx_rates;
do $$ begin insert into fx_rates(currency, usd_per, rate_date) values ('GBP', 1.3, current_date); raise notice 'ANON INSERTED A RATE (bad)'; exception when others then raise notice 'blocked ok: anon insert (%)', sqlerrm; end $$;
do $$ declare n int; begin update fx_rates set usd_per = 99 where currency = 'EUR'; get diagnostics n = row_count; if n > 0 then raise notice 'ANON UPDATED A RATE (bad)'; else raise notice 'blocked ok: anon update touched 0 rows'; end if; exception when others then raise notice 'blocked ok: anon update (%)', sqlerrm; end $$;
do $$ declare n int; begin delete from fx_rates; get diagnostics n = row_count; if n > 0 then raise notice 'ANON DELETED RATES (bad)'; else raise notice 'blocked ok: anon delete touched 0 rows'; end if; exception when others then raise notice 'blocked ok: anon delete (%)', sqlerrm; end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
do $$ begin insert into fx_rates(currency, usd_per, rate_date) values ('GBP', 1.3, current_date); raise notice 'SIGNED-IN USER INSERTED A RATE (bad)'; exception when others then raise notice 'blocked ok: signed-in insert (%)', sqlerrm; end $$;
do $$ begin update fx_rates set usd_per = 99 where currency = 'EUR'; raise notice 'SIGNED-IN USER UPDATED A RATE (bad)'; exception when others then raise notice 'blocked ok: signed-in update'; end $$;
do $$ begin delete from fx_rates; raise notice 'SIGNED-IN USER DELETED RATES (bad)'; exception when others then raise notice 'blocked ok: signed-in delete'; end $$;
reset role;

select 'rate unchanged' as case, usd_per, case when usd_per = 1.16 then 'ok' else '(bad)' end as verdict from fx_rates where currency = 'EUR';
do $$ begin insert into fx_rates(currency, usd_per, rate_date) values ('euro', 1, current_date); raise notice 'BAD CURRENCY CODE ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: bad currency code'; end $$;
select 'countries defaults to empty' as case, countries, case when countries = '{}' then 'ok' else '(bad)' end as verdict from jobs where title = 'Rules Role';

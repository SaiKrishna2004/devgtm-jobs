-- Run after 01-10 and migration 0013 on the same LOCAL test database. LOCAL ONLY.
-- Proves: fx_rates is world-readable but not writable by anon or signed-in users; jobs.countries defaults to empty.
reset role;
insert into fx_rates(currency, usd_per, rate_date) values ('EUR', 1.16, '2026-12-07');

set role anon;
select 'anon reads fx rates' as case, count(*) as rows, case when count(*) = 1 then 'ok' else '(bad)' end as verdict from fx_rates;
do $$ begin insert into fx_rates(currency, usd_per, rate_date) values ('GBP', 1.3, current_date); raise notice 'ANON INSERTED A RATE (bad)'; exception when others then raise notice 'blocked ok: anon insert (%)', sqlerrm; end $$;
do $$ declare n int; begin update fx_rates set usd_per = 99 where currency = 'EUR'; get diagnostics n = row_count; if n > 0 then raise notice 'anon UPDATED A RATE (bad): % rows', n; else raise notice 'blocked ok: anon update affected 0 rows'; end if; exception when others then raise notice 'blocked ok: anon update errored (%)', sqlerrm; end $$;
do $$ declare n int; begin delete from fx_rates; get diagnostics n = row_count; if n > 0 then raise notice 'anon DELETED % RATES (bad)', n; else raise notice 'blocked ok: anon delete affected 0 rows'; end if; exception when others then raise notice 'blocked ok: anon delete errored (%)', sqlerrm; end $$;
reset role;
select 'fx_rates intact after anon attempts: EUR row present, 1.16, only row' as case, count(*) as rows, max(usd_per) as usd_per, case when count(*) = 1 and bool_and(currency = 'EUR' and usd_per = 1.16) then 'ok' else '(bad)' end as verdict from fx_rates;

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
do $$ begin insert into fx_rates(currency, usd_per, rate_date) values ('GBP', 1.3, current_date); raise notice 'SIGNED-IN USER INSERTED A RATE (bad)'; exception when others then raise notice 'blocked ok: signed-in insert (%)', sqlerrm; end $$;
do $$ declare n int; begin update fx_rates set usd_per = 99 where currency = 'EUR'; get diagnostics n = row_count; if n > 0 then raise notice 'signed-in UPDATED A RATE (bad): % rows', n; else raise notice 'blocked ok: signed-in update affected 0 rows'; end if; exception when others then raise notice 'blocked ok: signed-in update errored (%)', sqlerrm; end $$;
do $$ declare n int; begin delete from fx_rates; get diagnostics n = row_count; if n > 0 then raise notice 'signed-in DELETED % RATES (bad)', n; else raise notice 'blocked ok: signed-in delete affected 0 rows'; end if; exception when others then raise notice 'blocked ok: signed-in delete errored (%)', sqlerrm; end $$;
reset role;

select 'fx_rates intact after signed-in attempts: EUR row present, 1.16, only row' as case, count(*) as rows, max(usd_per) as usd_per, case when count(*) = 1 and bool_and(currency = 'EUR' and usd_per = 1.16) then 'ok' else '(bad)' end as verdict from fx_rates;
do $$ begin insert into fx_rates(currency, usd_per, rate_date) values ('euro', 1, current_date); raise notice 'BAD CURRENCY CODE ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: bad currency code'; end $$;
select 'countries defaults to empty' as case, countries, case when countries = '{}' then 'ok' else '(bad)' end as verdict from jobs where title = 'Rules Role';

-- Run after 01-17 and migration 0022 on the same LOCAL test database. LOCAL ONLY.
-- Proves: the stored derived columns cannot be forged by a signed-in poster (pay_usd is recomputed from the salary, card_key is not theirs to
-- set, level and years_bucket are generated), refresh_pay_usd is not callable by users, and the single-pass facets agree with the page query.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users(id,email) values ('d4d4d4d4-0000-0000-0000-000000000018','poster18@speed18.dev') on conflict do nothing;
insert into companies(id, slug, name, domain, category, devtool_verified) values ('f2f2f2f2-0000-0000-0000-000000000018','speed-18','Speed 18','speed18.dev','Database', true) on conflict do nothing;
insert into jobs(id, company_id, source, external_id, title, role_family, location, workplace, status, seniority, years_min, salary_min, salary_max, salary_currency, salary_period, posted_by)
  values ('f3f3f3f3-0000-0000-0000-000000000018','f2f2f2f2-0000-0000-0000-000000000018','direct','speed18','Speed Role','sales','London','remote','live','lead',4,100000,120000,'USD','year','d4d4d4d4-0000-0000-0000-000000000018');
insert into jobs(id, company_id, source, external_id, title, role_family, location, workplace, status, card_key)
  values ('f3f3f3f3-0000-0000-0000-000000000019','f2f2f2f2-0000-0000-0000-000000000018','ashby','speed19','Other Role','sales','London','remote','live', null);

select 'stored values are derived on insert' as case, level, years_bucket, pay_usd,
  case when level = 'senior' and years_bucket = '3-5' and pay_usd = 120000 then 'ok' else '(bad)' end as verdict from jobs where id = 'f3f3f3f3-0000-0000-0000-000000000018';

-- The poster edits their own job through the API and tries to forge the derived columns.
set role authenticated;
select set_config('request.jwt.claim.sub','d4d4d4d4-0000-0000-0000-000000000018',false), set_config('request.jwt.claims','{"email":"poster18@speed18.dev"}',false);
do $$ begin
  update jobs set pay_usd = 999999999, card_key = 'someone-elses-card' where id = 'f3f3f3f3-0000-0000-0000-000000000018';
exception when others then null; end $$;
reset role;
select 'poster cannot forge pay_usd or card_key' as case, pay_usd, card_key,
  case when pay_usd = 120000 and card_key is null then 'ok' else '(bad)' end as verdict from jobs where id = 'f3f3f3f3-0000-0000-0000-000000000018';
-- Changing the salary recomputes pay_usd by itself.
update jobs set salary_max = 150000 where id = 'f3f3f3f3-0000-0000-0000-000000000018';
select 'salary change recomputes pay_usd' as case, pay_usd, case when pay_usd = 150000 then 'ok' else '(bad)' end as verdict from jobs where id = 'f3f3f3f3-0000-0000-0000-000000000018';
-- The ingest (no user session) may set card_key.
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
update jobs set card_key = 'ingest-card' where id = 'f3f3f3f3-0000-0000-0000-000000000019';
select 'ingest can set card_key' as case, card_key, case when card_key = 'ingest-card' then 'ok' else '(bad)' end as verdict from jobs where id = 'f3f3f3f3-0000-0000-0000-000000000019';

-- Generated columns cannot be written; refresh_pay_usd is not for users.
do $$ begin update jobs set level = 'entry' where id = 'f3f3f3f3-0000-0000-0000-000000000018'; raise notice 'GENERATED COLUMN WRITTEN (bad)'; exception when others then raise notice 'blocked ok: generated column is read-only'; end $$;
set role anon;
do $$ begin perform public.refresh_pay_usd(); raise notice 'ANON RAN refresh_pay_usd (bad)'; exception when others then raise notice 'blocked ok: anon cannot refresh pay'; end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','d4d4d4d4-0000-0000-0000-000000000018',false);
do $$ begin perform public.refresh_pay_usd(); raise notice 'MEMBER RAN refresh_pay_usd (bad)'; exception when others then raise notice 'blocked ok: member cannot refresh pay'; end $$;
reset role;

-- The single-pass facets equal the page query's own count for the same filters.
select 'facets: family count equals result total' as case,
  (public.feed_facets('{"company":"speed-18"}'::jsonb)->'family'->>'sales')::int as facet,
  (public.feed('{"company":"speed-18"}'::jsonb)->>'total')::int as total,
  case when (public.feed_facets('{"company":"speed-18"}'::jsonb)->'family'->>'sales')::int = (public.feed('{"company":"speed-18"}'::jsonb)->>'total')::int then 'ok' else '(bad)' end as verdict;
select 'facets: a filter that matches nothing counts nothing' as case,
  public.feed_facets('{"company":"speed-18","level":["entry"]}'::jsonb)->'family' as f,
  case when public.feed_facets('{"company":"speed-18","level":["entry"]}'::jsonb)->'family' = '{}'::jsonb then 'ok' else '(bad)' end as verdict;

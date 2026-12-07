-- Run after 01-16 and migration 0021 on the same LOCAL test database. LOCAL ONLY.
-- Proves: the SQL feed shows only live jobs of companies that have not opted out, to anon and signed-in users alike (security invoker, RLS
-- still applies); a hostile filter value cannot change the SQL; unknown facets/count kinds are refused; the per-company cap, card grouping
-- (jobs.card_key) and facet counts behave; and nothing in the feed can write.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into companies(id, slug, name, domain, category, devtool_verified) values
  ('f0f0f0f0-0000-0000-0000-000000000001','feed-a','Feed A','feed-a.dev','Database', true),
  ('f0f0f0f0-0000-0000-0000-000000000002','feed-b','Feed B','feed-b.dev','Observability', true),
  ('f0f0f0f0-0000-0000-0000-000000000003','feed-gone','Feed Gone','feed-gone.dev','Database', true) on conflict do nothing;
update companies set opted_out = true where slug = 'feed-gone';
-- Feed A: four sales roles (the cap of 2 hides two), one near-duplicate pair sharing a card_key. Feed B: one pending, one closed, one live.
insert into jobs(id, company_id, source, external_id, title, role_family, location, workplace, status, posted_at, countries) values
  ('f1f1f1f1-0000-0000-0000-000000000001','f0f0f0f0-0000-0000-0000-000000000001','ashby','a1','Account Executive','sales','New York','remote','live', now() - interval '1 day', '{United States}'),
  ('f1f1f1f1-0000-0000-0000-000000000002','f0f0f0f0-0000-0000-0000-000000000001','ashby','a2','Account Executive','sales','New York','hybrid','live', now() - interval '2 days', '{United States}'),
  ('f1f1f1f1-0000-0000-0000-000000000003','f0f0f0f0-0000-0000-0000-000000000001','ashby','a3','Sales Engineer','solutions','London','remote','live', now() - interval '3 days', '{United Kingdom}'),
  ('f1f1f1f1-0000-0000-0000-000000000004','f0f0f0f0-0000-0000-0000-000000000001','ashby','a4','Developer Advocate','devrel','Berlin','remote','live', now() - interval '4 days', '{Germany}'),
  ('f1f1f1f1-0000-0000-0000-000000000005','f0f0f0f0-0000-0000-0000-000000000002','ashby','b1','Pending Role','sales','Paris','remote','pending', now(), '{France}'),
  ('f1f1f1f1-0000-0000-0000-000000000006','f0f0f0f0-0000-0000-0000-000000000002','ashby','b2','Closed Role','sales','Paris','remote','closed', now(), '{France}'),
  ('f1f1f1f1-0000-0000-0000-000000000007','f0f0f0f0-0000-0000-0000-000000000002','ashby','b3','Live Role B','marketing','Paris','remote','live', now() - interval '5 days', '{France}'),
  ('f1f1f1f1-0000-0000-0000-000000000008','f0f0f0f0-0000-0000-0000-000000000003','ashby','g1','Opted Out Role','sales','Paris','remote','live', now(), '{France}')
  on conflict do nothing;
update jobs set card_key = 'near-dup-card' where id in ('f1f1f1f1-0000-0000-0000-000000000001','f1f1f1f1-0000-0000-0000-000000000002');

-- The view's own rule, with RLS out of the way (table owner): opted-out and non-live jobs are still excluded.
select 'view itself excludes opted-out and non-live' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict
  from public.live_jobs where title in ('Pending Role', 'Closed Role', 'Opted Out Role');

-- anon and a signed-in member see exactly the same feed: live jobs of companies that have not opted out.
set role anon;
select 'anon feed total' as case, (public.feed('{"company":"feed-a"}'::jsonb)->>'total')::int as total,
  case when (public.feed('{"company":"feed-a"}'::jsonb)->>'total')::int = 3 then 'ok' else '(bad)' end as verdict;  -- 4 live jobs, 2 share a card
select 'pending, closed and opted-out never appear' as case, count(*) as rows, case when count(*) = 0 then 'ok' else '(bad)' end as verdict
  from public.live_jobs where title in ('Pending Role', 'Closed Role', 'Opted Out Role');
select 'feed excludes opted-out company' as case, (public.feed('{"q":"opted out"}'::jsonb)->>'total')::int as total,
  case when (public.feed('{"q":"opted out"}'::jsonb)->>'total')::int = 0 then 'ok' else '(bad)' end as verdict;
select 'stats count cards and companies' as case, public.feed_stats() as stats,
  case when (public.feed_stats()->>'companies')::int >= 2 then 'ok' else '(bad)' end as verdict;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','d1d1d1d1-0000-0000-0000-000000000001',false), set_config('request.jwt.claims','{"email":"member16@gmail.com"}',false);
select 'member sees the same feed' as case, (public.feed('{"company":"feed-a"}'::jsonb)->>'total')::int as total,
  case when (public.feed('{"company":"feed-a"}'::jsonb)->>'total')::int = 3 then 'ok' else '(bad)' end as verdict;
reset role;

set role anon;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
-- Cards: the two New York postings are one card, with both locations carried.
select 'near-duplicates are one card' as case, jsonb_array_length(public.feed('{"company":"feed-a"}'::jsonb)->'items') as items,
  case when jsonb_array_length(public.feed('{"company":"feed-a"}'::jsonb)->'items') = 3 then 'ok' else '(bad)' end as verdict;
-- Facet counts count cards, with every other filter applied.
select 'family facet counts cards' as case, public.feed('{"company":"feed-a"}'::jsonb)->'facets'->'family' as f,
  case when (public.feed('{"company":"feed-a"}'::jsonb)->'facets'->'family'->>'sales')::int = 1 then 'ok' else '(bad)' end as verdict;
-- The cap: with no company filter a company shows at most 2 cards per page and the rest fold into one "+N more" row.
select 'cap folds the rest into +N more' as case,
  (select count(*) from jsonb_array_elements(public.feed('{"family":["sales","solutions","devrel"]}'::jsonb)->'items') i where i->>'kind' = 'job' and i->'card'->>'company_id' = 'f0f0f0f0-0000-0000-0000-000000000001') as shown,
  case when (select count(*) from jsonb_array_elements(public.feed('{"family":["sales","solutions","devrel"]}'::jsonb)->'items') i where i->>'kind' = 'job' and i->'card'->>'company_id' = 'f0f0f0f0-0000-0000-0000-000000000001') = 2
        and (select (i->>'count')::int from jsonb_array_elements(public.feed('{"family":["sales","solutions","devrel"]}'::jsonb)->'items') i where i->>'kind' = 'more' and i->'company'->>'id' = 'f0f0f0f0-0000-0000-0000-000000000001') = 1 then 'ok' else '(bad)' end as verdict;

-- A hostile filter value is data, never SQL: these return a count (zero) and change nothing.
select 'quote in q is only text' as case, (public.feed('{"q":"x'' or true --"}'::jsonb)->>'total')::int as total,
  case when (public.feed('{"q":"x'' or true --"}'::jsonb)->>'total')::int = 0 then 'ok' else '(bad)' end as verdict;
select 'quote in family is only text' as case, (public.feed('{"family":["sales'') or (true"]}'::jsonb)->>'total')::int as total,
  case when (public.feed('{"family":["sales'') or (true"]}'::jsonb)->>'total')::int = 0 then 'ok' else '(bad)' end as verdict;
select 'quote in company is only text' as case, (public.feed('{"company":"a'' or ''1''=''1"}'::jsonb)->>'total')::int as total,
  case when (public.feed('{"company":"a'' or ''1''=''1"}'::jsonb)->>'total')::int = 0 then 'ok' else '(bad)' end as verdict;
do $$ begin perform public.feed_facet_counts('{}'::jsonb, 'role_family; drop table jobs'); raise notice 'UNKNOWN FACET ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: unknown facet refused'; end $$;
do $$ begin perform public.feed_count('{}'::jsonb, null, 'true; drop table jobs'); raise notice 'UNKNOWN COUNT KIND ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: unknown count kind refused'; end $$;
do $$ begin perform public.feed(('{"q":"' || repeat('x', 5000) || '"}')::jsonb); raise notice 'OVERSIZE FILTERS ACCEPTED (bad)'; exception when others then raise notice 'blocked ok: oversize filters refused'; end $$;

-- Read-only: the feed cannot change data, and the view takes no writes.
do $$ begin insert into public.live_jobs(id) values (gen_random_uuid()); raise notice 'VIEW ACCEPTED A WRITE (bad)'; exception when others then raise notice 'blocked ok: live_jobs is read-only'; end $$;
reset role;
select 'jobs unchanged by reads' as case, count(*) as rows, case when count(*) = 8 then 'ok' else '(bad)' end as verdict from jobs where id::text like 'f1f1f1f1-%';

-- Pay: a figure in another currency is converted to a yearly USD amount; with no figure there is none.
update jobs set salary_min = 100000, salary_max = 120000, salary_currency = 'EUR', salary_period = 'year' where id = 'f1f1f1f1-0000-0000-0000-000000000003';
select 'pay is converted to yearly USD' as case, public.job_pay_usd(100000, 120000, 'EUR', 'year') as usd,
  case when abs(public.job_pay_usd(100000, 120000, 'EUR', 'year') - 120000 * public.usd_per('EUR')) < 1 and public.job_pay_usd(null, null, 'EUR', 'year') is null and public.job_pay_usd(10, 10, 'ZZZ', 'year') is null then 'ok' else '(bad)' end as verdict;

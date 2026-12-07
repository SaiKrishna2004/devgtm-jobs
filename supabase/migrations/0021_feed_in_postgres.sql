-- 0021: the feed is computed in Postgres (FIX_QUEUE 38, Batch S step 2).
-- Before: one cached object holding every live job (1.68 MB of the 2 MB platform cache limit at 1,402 jobs) filtered in JavaScript on
-- every request. After: filtering, facet counts, sorting, pagination, the per-company cap and card grouping run here, and the app reads
-- one page. The old JavaScript is kept as lib/feed-reference.ts, the executable specification this is proven identical to
-- (scripts/feed-equivalence.ts compares ids, order, totals and facet counts).
--
-- Everything is SECURITY INVOKER: the caller's own row level security still applies (anon sees live jobs of non-opted-out companies, as
-- before). Nothing here writes. The entry points are feed(), feed_top(), feed_new_since() and feed_stats().
--
-- Near-duplicate cards (same company and title, shared city, different workplace) are DETECTED by the same TypeScript the app always
-- used (lib/near-duplicates.ts: city parsing and aliases are not worth re-implementing in SQL) and stored in jobs.card_key by the ingest.
-- NULL means "its own dedupe_key". Everything else about cards is SQL.

alter table public.jobs add column card_key text;
create index jobs_live_card_key_idx on public.jobs (card_key) where status = 'live';
create index jobs_live_workplace_idx on public.jobs (workplace) where status = 'live';
create index jobs_live_shown_idx on public.jobs ((coalesce(posted_at, first_seen_at)) desc) where status = 'live';

-- ---------------------------------------------------------------------------------------------------------------------------
-- Small pure helpers (same rules as lib/feed-filters.ts and lib/fx.ts)
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.job_level(s text) returns text
  language sql immutable parallel safe set search_path = public, pg_temp
as $$ select case s when 'entry' then 'entry' when 'mid' then 'mid' when 'senior' then 'senior' when 'lead' then 'senior' when 'exec' then 'leadership' end $$;

create function public.years_bucket(y integer) returns text
  language sql immutable parallel safe set search_path = public, pg_temp
as $$ select case when y is null or y < 0 then null when y <= 2 then '0-2' when y <= 5 then '3-5' else '6plus' end $$;

-- USD per unit of a currency: today's stored rate, else the same fallback table lib/fx.ts uses.
create function public.usd_per(cur text) returns double precision
  language sql stable set search_path = public, pg_temp
as $$
  select coalesce(
    (select f.usd_per::float8 from public.fx_rates f where f.currency = upper(cur) and f.currency ~ '^[A-Z]{3}$' and f.usd_per > 0),
    (select (e.value)::float8 from jsonb_each_text('{"USD":1,"EUR":1.08,"GBP":1.27,"CAD":0.73,"AUD":0.65,"SGD":0.74,"CHF":1.12,"INR":0.012,"JPY":0.0067,"SEK":0.095,"NOK":0.093,"DKK":0.145,"PLN":0.25,"BRL":0.18,"ILS":0.27}'::jsonb) e where e.key = upper(cur))
  )
$$;

-- Yearly pay in USD (top of the range), NULL when there is no pay or no rate (lib/fx.ts toAnnualUsd).
create function public.job_pay_usd(pmin integer, pmax integer, cur text, period text) returns double precision
  language sql stable set search_path = public, pg_temp
as $$
  select case when cur is null or cur = '' or (pmin is null and pmax is null) then null
    else greatest(coalesce(pmin, 0), coalesce(pmax, 0))::float8
         * (case when period = 'month' then 12 when period = 'hour' then 2080 else 1 end)
         * public.usd_per(cur) end
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- The live jobs, one row per posting, with the derived columns the feed filters and sorts on.
-- ---------------------------------------------------------------------------------------------------------------------------
create view public.live_jobs with (security_invoker = true) as
select j.id, j.title, j.role_family, j.location, j.workplace, j.region, j.is_founding, j.years_min, j.seniority, j.countries, j.visa_sponsorship,
       j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis,
       j.first_seen_at, j.posted_at, j.last_verified_at, j.dedupe_key, j.company_id,
       coalesce(j.card_key, j.dedupe_key) as card_key,
       coalesce(j.posted_at, j.first_seen_at) as shown_at,
       public.job_pay_usd(j.salary_min, j.salary_max, j.salary_currency, j.salary_period) as pay_usd,
       c.slug as company_slug, c.name as company_name, c.category as company_category
  from public.jobs j
  join public.companies c on c.id = j.company_id
 where j.status = 'live' and not c.opted_out;
grant select on public.live_jobs to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
-- The WHERE clause for a set of filters. Only FIXED fragments are ever concatenated; every value is read from $1 (the filters as jsonb)
-- when the query runs, so no filter value can change the SQL. `skip` leaves one filter out (a facet is counted with every OTHER filter on).
-- p keys: q, family[], region[], workplace[], category[], country[], level[], years[], founding, salary, minpay, basis, nopay, company,
--         company_id, posted, since, exclude_key.
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.feed_where(p jsonb, skip text default null) returns text
  language plpgsql immutable set search_path = public, pg_temp
as $$
declare
  w text := 'true';
  has_pay_filter boolean := coalesce((p->>'minpay')::int, 0) > 0 or coalesce(p->>'basis', '') <> '';
begin
  if skip is distinct from 'family' and jsonb_array_length(coalesce(p->'family', '[]'::jsonb)) > 0 then
    w := w || ' and j.role_family = any(array(select jsonb_array_elements_text($1->''family'')))'; end if;
  if skip is distinct from 'region' and jsonb_array_length(coalesce(p->'region', '[]'::jsonb)) > 0 then
    w := w || ' and j.region is not null and j.region = any(array(select jsonb_array_elements_text($1->''region'')))'; end if;
  if skip is distinct from 'workplace' and jsonb_array_length(coalesce(p->'workplace', '[]'::jsonb)) > 0 then
    w := w || ' and j.workplace = any(array(select jsonb_array_elements_text($1->''workplace'')))'; end if;
  if skip is distinct from 'category' and jsonb_array_length(coalesce(p->'category', '[]'::jsonb)) > 0 then
    w := w || ' and j.company_category is not null and j.company_category = any(array(select jsonb_array_elements_text($1->''category'')))'; end if;
  if skip is distinct from 'country' and jsonb_array_length(coalesce(p->'country', '[]'::jsonb)) > 0 then
    w := w || ' and j.countries && array(select jsonb_array_elements_text($1->''country''))'; end if;
  if skip is distinct from 'level' and jsonb_array_length(coalesce(p->'level', '[]'::jsonb)) > 0 then
    w := w || ' and public.job_level(j.seniority) = any(array(select jsonb_array_elements_text($1->''level'')))'; end if;
  if skip is distinct from 'years' and jsonb_array_length(coalesce(p->'years', '[]'::jsonb)) > 0 then
    w := w || ' and public.years_bucket(j.years_min) = any(array(select jsonb_array_elements_text($1->''years'')))'; end if;
  if skip is distinct from 'pay' and has_pay_filter then
    -- passesPay: no pay -> only when "show them" is on; else the basis must match (if one is chosen) and the figure must reach the minimum.
    w := w || ' and case when j.pay_usd is null then coalesce(($1->>''nopay'')::boolean, false)'
              || ' else (coalesce($1->>''basis'', '''') = '''' or j.salary_basis = $1->>''basis'') and j.pay_usd >= coalesce(($1->>''minpay'')::int, 0) * 1000.0 end';
  end if;
  if skip is distinct from 'company' and coalesce(p->>'company', '') <> '' then
    w := w || ' and j.company_slug = $1->>''company'''; end if;
  if coalesce(p->>'company_id', '') <> '' then
    w := w || ' and j.company_id = ($1->>''company_id'')::uuid'; end if;
  if skip is distinct from 'posted' and coalesce(p->>'posted', '') in ('24h', '7d', '30d') then
    w := w || ' and j.shown_at >= now() - (case $1->>''posted'' when ''24h'' then interval ''24 hours'' when ''7d'' then interval ''7 days'' else interval ''30 days'' end)'; end if;
  if skip is distinct from 'founding' and coalesce((p->>'founding')::boolean, false) then
    w := w || ' and j.is_founding'; end if;
  if skip is distinct from 'salary' and coalesce((p->>'salary')::boolean, false) then
    w := w || ' and (j.salary_min is not null or j.salary_max is not null) and j.salary_currency is not null and j.salary_currency <> '''''; end if;
  if coalesce(p->>'q', '') <> '' then
    -- every word must appear in "title company location category" (lib/jobs.ts matches())
    w := w || ' and not exists (select 1 from unnest(regexp_split_to_array(lower(left($1->>''q'', 100)), ''\s+'')) t(w) where t.w <> '''''
              || ' and strpos(lower(j.title || '' '' || j.company_name || '' '' || coalesce(j.location, '''') || '' '' || coalesce(j.company_category, '''')), t.w) = 0)'; end if;
  if coalesce(p->>'since', '') <> '' then
    w := w || ' and j.shown_at > ($1->>''since'')::timestamptz'; end if;
  if coalesce(p->>'exclude_key', '') <> '' then
    w := w || ' and j.card_key <> $1->>''exclude_key'''; end if;
  return w;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- The matching cards in display order, one row per card: pos, card_key, rep_id (the card's newest posting), company_id, locs (the
-- locations of every matching posting in the card, newest first; the app tidies them with lib/format.ts splitLocations).
-- Newest: day (UTC) desc, then the day's roles are interleaved across companies (a company's 1st, 2nd... in turn, the company with
-- more roles that day first). Highest pay and Company A-Z as in lib/feed-sort.ts. All ties end on the same keys the JavaScript used.
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.feed_ordered(p jsonb) returns table (pos bigint, card_key text, rep_id uuid, company_id uuid, locs text[])
  language plpgsql stable set search_path = public, pg_temp
as $$
declare
  sort text := coalesce(p->>'sort', 'newest');
  ord text;
begin
  ord := case sort
    when 'salary'  then 'r.pay_usd desc nulls last, r.shown_at desc, r.rep_id'
    when 'company' then 'lower(r.company_name) collate "C", r.shown_at desc, r.rep_id'
    else 'r.day desc, r.rank_in_day, r.cnt_in_day desc, lower(r.company_name) collate "C", r.company_id' end;
  return query execute format($f$
    with m as (select j.* from public.live_jobs j where %s),
    g as (
      select m.*,
             row_number() over w as rn,
             min(m.id::text) over (partition by m.card_key) as first_id,
             array_agg(m.location) over (partition by m.card_key order by m.posted_at desc nulls last, m.id rows between unbounded preceding and unbounded following) as locs
        from m
      window w as (partition by m.card_key order by m.posted_at desc nulls last, m.id)
    ),
    c as (
      select g.id as rep_id, g.card_key, g.company_id, g.company_name, g.shown_at, g.pay_usd, g.first_id, g.locs,
             (g.shown_at at time zone 'UTC')::date as day
        from g where g.rn = 1
    ),
    r as (
      select c.*, row_number() over (partition by c.company_id, c.day order by c.shown_at desc, c.first_id) as rank_in_day,
                  count(*) over (partition by c.company_id, c.day) as cnt_in_day
        from c
    )
    select row_number() over (order by %s)::bigint, r.card_key, r.rep_id, r.company_id, r.locs
      from r order by 1
  $f$, public.feed_where(p), ord) using p;
end $$;

-- One card as the app's Card type (JobRow plus company), with the company's signals (distinct live roles, and those first listed in 30 days).
create function public.feed_card(rep uuid, locs text[]) returns jsonb
  language sql stable set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', j.id, 'title', j.title, 'role_family', j.role_family, 'location', j.location, 'workplace', j.workplace, 'region', j.region,
    'is_founding', j.is_founding, 'years_min', j.years_min, 'seniority', j.seniority, 'countries', coalesce(j.countries, '{}'),
    'visa_sponsorship', j.visa_sponsorship, 'salary_min', j.salary_min, 'salary_max', j.salary_max, 'salary_currency', j.salary_currency,
    'salary_period', j.salary_period, 'salary_basis', j.salary_basis, 'first_seen_at', j.first_seen_at, 'posted_at', j.posted_at,
    'last_verified_at', j.last_verified_at, 'dedupe_key', j.card_key, 'company_id', j.company_id,
    'pay_usd', j.pay_usd, 'pay_converted', j.pay_usd is not null and upper(j.salary_currency) <> 'USD',
    'locations_raw', to_jsonb(coalesce(locs, '{}'::text[])),
    'company', jsonb_build_object(
      'id', c.id, 'slug', c.slug, 'name', c.name, 'domain', c.domain, 'website', c.website, 'logo_url', c.logo_url, 'one_liner', c.one_liner,
      'category', c.category, 'github_org', c.github_org, 'docs_url', c.docs_url, 'github_stars', c.github_stars,
      'open_roles', s.open_roles, 'added_30d', s.added_30d))
  from public.live_jobs j
  join public.companies c on c.id = j.company_id
  cross join lateral (
    select count(distinct l.card_key) as open_roles,
           count(distinct l.card_key) filter (where l.shown_at >= now() - interval '30 days') as added_30d
      from public.live_jobs l where l.company_id = j.company_id) s
 where j.id = rep
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Facet counts: each facet counts distinct cards with every OTHER filter applied (lib/jobs.ts getFeed).
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.feed_facet_counts(p jsonb, facet text) returns jsonb
  language plpgsql stable set search_path = public, pg_temp
as $$
declare
  expr text;
  out jsonb;
begin
  if facet not in ('family', 'region', 'workplace', 'category', 'level', 'years', 'country') then raise exception 'unknown facet'; end if;
  if facet = 'country' then
    execute format($f$select coalesce(jsonb_object_agg(v, n), '{}'::jsonb) from (
      select v, count(distinct j.card_key) as n from public.live_jobs j cross join lateral unnest(j.countries) as v where %s group by v) x$f$,
      public.feed_where(p, 'country')) into out using p;
    return out;
  end if;
  expr := case facet
    when 'family' then 'j.role_family' when 'region' then 'j.region' when 'workplace' then 'nullif(j.workplace, ''unknown'')'
    when 'category' then 'j.company_category' when 'level' then 'public.job_level(j.seniority)' else 'public.years_bucket(j.years_min)' end;
  execute format($f$select coalesce(jsonb_object_agg(v, n), '{}'::jsonb) from (
    select %s as v, count(distinct j.card_key) as n from public.live_jobs j where %s group by 1) x where v is not null$f$,
    expr, public.feed_where(p, facet)) into out using p;
  return out;
end $$;

-- Counts distinct cards matching p. `kind` picks a FIXED extra condition (never SQL from the caller): all, founding, salary, no_pay.
create function public.feed_count(p jsonb, skip text, kind text) returns bigint
  language plpgsql stable set search_path = public, pg_temp
as $$
declare
  n bigint;
  extra text := case kind
    when 'all' then 'true'
    when 'founding' then 'j.is_founding'
    when 'salary' then '(j.salary_min is not null or j.salary_max is not null) and j.salary_currency is not null and j.salary_currency <> '''''
    when 'no_pay' then 'j.pay_usd is null' end;
begin
  if extra is null then raise exception 'unknown count kind'; end if;
  execute format('select count(distinct j.card_key) from public.live_jobs j where %s and %s', public.feed_where(p, skip), extra) into n using p;
  return n;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- The page. p also carries page, page_size (default 20) and cap (default 2). Returns
--   { items: [ {kind:'job', card} | {kind:'more', company, count} ], page, pages, total, facets, noPay, companyName }
-- The per-company cap (Newest only, and only without a company filter or search) works exactly as lib/jobs.ts did: within one page of
-- `page_size` shown cards a company shows at most `cap`; the rest are folded into one "+N more" row placed after its last shown card.
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.feed(p jsonb) returns jsonb
  language plpgsql stable set search_path = public, pg_temp
as $$
declare
  psize int := least(greatest(coalesce((p->>'page_size')::int, 20), 1), 100);
  cap   int := least(greatest(coalesce((p->>'cap')::int, 2), 1), 50);
  want  int := least(greatest(coalesce((p->>'page')::int, 1), 1), 500);
  capped boolean := coalesce(p->>'company', '') = '' and coalesce(p->>'q', '') = '' and coalesce(p->>'sort', 'newest') = 'newest';
  reps uuid[]; cos uuid[]; locs jsonb;
  total int; pages int; pg int;
  shown_pos int[] := '{}';
  more jsonb := '{}'::jsonb;
  -- scan state
  cur int := 1; shown int := 0; per jsonb := '{}'::jsonb; second jsonb := '{}'::jsonb; seen_more jsonb := '{}'::jsonb;
  i int; cid text; n int; target int;
  items jsonb := '[]'::jsonb; card jsonb; extra jsonb;
  facets jsonb; no_pay bigint := 0; cname text;
  has_pay_filter boolean := coalesce((p->>'minpay')::int, 0) > 0 or coalesce(p->>'basis', '') <> '';
begin
  if length(p::text) > 4000 then raise exception 'filters too large'; end if;

  select array_agg(o.rep_id order by o.pos), array_agg(o.company_id order by o.pos), coalesce(jsonb_agg(to_jsonb(o.locs) order by o.pos), '[]'::jsonb)
    into reps, cos, locs from public.feed_ordered(p) o;
  total := coalesce(cardinality(reps), 0);

  if not capped then
    pages := greatest(1, ceil(total / psize::numeric)::int);
    pg := least(want, pages);
    for i in ((pg - 1) * psize + 1)..least(pg * psize, total) loop shown_pos := shown_pos || i; end loop;
  else
    target := want;
    for pass in 1..2 loop
      cur := 1; shown := 0; per := '{}'::jsonb; second := '{}'::jsonb; seen_more := '{}'::jsonb; shown_pos := '{}'; more := '{}'::jsonb;
      for i in 1..total loop
        cid := cos[i]::text;
        n := coalesce((per->>cid)::int, 0);
        if n >= cap then
          if cur = target then
            seen_more := jsonb_set(seen_more, array[cid], to_jsonb(coalesce((seen_more->>cid)::int, 0) + 1), true);
          end if;
          continue;
        end if;
        per := jsonb_set(per, array[cid], to_jsonb(n + 1), true);
        if n + 1 = cap and cur = target then second := jsonb_set(second, array[cid], to_jsonb(i), true); end if;
        if cur = target then shown_pos := shown_pos || i; end if;
        shown := shown + 1;
        if shown = psize then cur := cur + 1; shown := 0; per := '{}'::jsonb; end if;
      end loop;
      pages := cur;
      if shown = 0 and cur > 1 then pages := cur - 1; end if;
      pg := least(want, pages);
      exit when pass = 2 or want <= pages;
      target := pages; -- asked for a page past the end: scan again for the last page
    end loop;
    more := seen_more;
  end if;

  -- items for the page, with each "+N more" row after the company's last shown card
  for i in 1..coalesce(cardinality(shown_pos), 0) loop
    card := public.feed_card(reps[shown_pos[i]], (select array_agg(x) from jsonb_array_elements_text(locs->(shown_pos[i] - 1)) x));
    items := items || jsonb_build_array(jsonb_build_object('kind', 'job', 'card', card));
    cid := cos[shown_pos[i]]::text;
    if capped and more ? cid and (second->>cid)::int = shown_pos[i] then
      items := items || jsonb_build_array(jsonb_build_object('kind', 'more', 'company', card->'company', 'count', (more->>cid)::int));
    end if;
  end loop;

  facets := jsonb_build_object(
    'family', public.feed_facet_counts(p, 'family'), 'region', public.feed_facet_counts(p, 'region'), 'workplace', public.feed_facet_counts(p, 'workplace'),
    'category', public.feed_facet_counts(p, 'category'), 'country', public.feed_facet_counts(p, 'country'), 'level', public.feed_facet_counts(p, 'level'),
    'years', public.feed_facet_counts(p, 'years'),
    'founding', public.feed_count(p, 'founding', 'founding'),
    'salary', public.feed_count(p, 'salary', 'salary')
  );
  if has_pay_filter and not coalesce((p->>'nopay')::boolean, false) then
    no_pay := public.feed_count(p || '{"nopay": true}'::jsonb, null, 'no_pay');
  end if;
  if coalesce(p->>'company', '') <> '' then
    select j.company_name into cname from public.live_jobs j where j.company_slug = p->>'company' limit 1;
  end if;

  return jsonb_build_object('items', items, 'page', pg, 'pages', pages, 'total', total, 'facets', facets, 'noPay', no_pay, 'companyName', cname);
end $$;

-- The first `lim` cards in order, no cap and no paging (related roles).
create function public.feed_top(p jsonb, lim integer) returns jsonb
  language sql stable set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(public.feed_card(o.rep_id, o.locs) order by o.pos), '[]'::jsonb)
    from public.feed_ordered(p) o where o.pos <= least(greatest(lim, 1), 50)
$$;

-- How many cards matching the filters were posted after p->since (saved searches: "N new since you last looked").
create function public.feed_new_since(p jsonb) returns bigint
  language sql stable set search_path = public, pg_temp
as $$ select public.feed_count(p, null, 'all') $$;

-- Headline numbers for About and the share image.
create function public.feed_stats() returns jsonb
  language sql stable set search_path = public, pg_temp
as $$ select jsonb_build_object('roles', count(distinct card_key), 'companies', count(distinct company_id)) from public.live_jobs $$;

-- Grants: private by default since 0016, so each entry point and helper is granted on purpose. All are read-only over data the caller may already read.
grant execute on function public.job_level(text), public.years_bucket(integer), public.usd_per(text), public.job_pay_usd(integer, integer, text, text),
  public.feed_where(jsonb, text), public.feed_ordered(jsonb), public.feed_card(uuid, text[]), public.feed_facet_counts(jsonb, text),
  public.feed_count(jsonb, text, text), public.feed(jsonb), public.feed_top(jsonb, integer), public.feed_new_since(jsonb), public.feed_stats()
  to anon, authenticated;

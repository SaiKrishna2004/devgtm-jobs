-- 0022: feed speed (FIX_QUEUE 38, step 2.5). Measured on the real 1,401 live jobs (in-memory Postgres): one feed() call took 36 ms at the
-- median but 530-630 ms for the pay filters, because the yearly USD pay was recomputed for every row several times per call (each time
-- reading fx_rates and parsing a fallback table), and the level and years buckets were recomputed per row for every facet.
-- Now the values are stored: level and years_bucket are generated columns (pure functions of other columns), pay_usd is kept by a trigger
-- when the salary changes and refreshed by refresh_pay_usd() after each ingest (exchange rates move daily). Facet counts become one pass.
--
-- Security: pay_usd and card_key are DERIVED. A signed-in poster can update their own job row through the API, so the trigger below
-- recomputes pay_usd from the salary fields every time and refuses a client-supplied card_key (only the ingest, which has no user
-- session, sets it). Otherwise a poster could set card_key to another company's key and take over that card in the feed.

alter table public.jobs
  add column level text generated always as (public.job_level(seniority)) stored,
  add column years_bucket text generated always as (public.years_bucket(years_min)) stored,
  add column pay_usd double precision;

create function public.jobs_derived() returns trigger
  language plpgsql set search_path = public, pg_temp
as $$
begin
  new.pay_usd := public.job_pay_usd(new.salary_min, new.salary_max, new.salary_currency, new.salary_period);
  if auth.uid() is not null then                    -- a signed-in client: card_key is not theirs to set
    new.card_key := case when tg_op = 'UPDATE' then old.card_key else null end;
  end if;
  return new;
end $$;
create trigger jobs_derived before insert or update on public.jobs for each row execute function public.jobs_derived();

-- Exchange rates change daily and jobs do not, so the ingest calls this at the end of every run. Service role only (not granted to anyone else).
create function public.refresh_pay_usd() returns integer
  language plpgsql set search_path = public, pg_temp
as $$
declare n integer;
begin
  update public.jobs j set pay_usd = public.job_pay_usd(j.salary_min, j.salary_max, j.salary_currency, j.salary_period)
   where j.pay_usd is distinct from public.job_pay_usd(j.salary_min, j.salary_max, j.salary_currency, j.salary_period);
  get diagnostics n = row_count;
  return n;
end $$;
select public.refresh_pay_usd();   -- backfill

-- usd_per no longer runs per row; keep it, but read the fallback table once per call rather than parsing JSON per currency.
create or replace function public.usd_per(cur text) returns double precision
  language sql stable set search_path = public, pg_temp
as $$
  select coalesce(
    (select f.usd_per::float8 from public.fx_rates f where f.currency = upper(cur) and f.currency ~ '^[A-Z]{3}$' and f.usd_per > 0),
    case upper(cur) when 'USD' then 1 when 'EUR' then 1.08 when 'GBP' then 1.27 when 'CAD' then 0.73 when 'AUD' then 0.65 when 'SGD' then 0.74
      when 'CHF' then 1.12 when 'INR' then 0.012 when 'JPY' then 0.0067 when 'SEK' then 0.095 when 'NOK' then 0.093 when 'DKK' then 0.145
      when 'PLN' then 0.25 when 'BRL' then 0.18 when 'ILS' then 0.27 end)
$$;

-- The view reads the stored values. (Dropped and recreated: new columns sit in the middle of the list.)
drop view public.live_jobs;
create view public.live_jobs with (security_invoker = true) as
select j.id, j.title, j.role_family, j.location, j.workplace, j.region, j.is_founding, j.years_min, j.seniority, j.countries, j.visa_sponsorship,
       j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_basis,
       j.first_seen_at, j.posted_at, j.last_verified_at, j.dedupe_key, j.company_id,
       coalesce(j.card_key, j.dedupe_key) as card_key,
       coalesce(j.posted_at, j.first_seen_at) as shown_at,
       j.pay_usd,
       j.level, j.years_bucket,
       c.slug as company_slug, c.name as company_name, c.category as company_category
  from public.jobs j
  join public.companies c on c.id = j.company_id
 where j.status = 'live' and not c.opted_out;
grant select on public.live_jobs to anon, authenticated;

-- Hot filters. At today's size a scan is fast; these keep it that way at 10x.
create index jobs_live_family_company_idx on public.jobs (role_family, company_id) where status = 'live';
create index jobs_live_level_idx on public.jobs (level) where status = 'live';
create index jobs_live_pay_idx on public.jobs (pay_usd) where status = 'live';
create index jobs_live_region_idx on public.jobs (region) where status = 'live';

-- ---------------------------------------------------------------------------------------------------------------------------
-- One condition per filter. feed_where() (same signature as in 0021) is these joined with AND, minus the one `skip` names, so the page query
-- keeps its meaning. feed_facets() below uses the same pieces, which is why the counts cannot drift from the results.
-- Only fixed fragments are concatenated; every value is read from $1 (the filters as jsonb) when the query runs.
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.feed_cond(p jsonb, name text) returns text
  language plpgsql immutable set search_path = public, pg_temp
as $$
declare has_pay_filter boolean := coalesce((p->>'minpay')::int, 0) > 0 or coalesce(p->>'basis', '') <> '';
begin
  return case name
    when 'family' then case when jsonb_array_length(coalesce(p->'family', '[]'::jsonb)) > 0 then 'j.role_family = any(array(select jsonb_array_elements_text($1->''family'')))' end
    when 'region' then case when jsonb_array_length(coalesce(p->'region', '[]'::jsonb)) > 0 then 'j.region is not null and j.region = any(array(select jsonb_array_elements_text($1->''region'')))' end
    when 'workplace' then case when jsonb_array_length(coalesce(p->'workplace', '[]'::jsonb)) > 0 then 'j.workplace = any(array(select jsonb_array_elements_text($1->''workplace'')))' end
    when 'category' then case when jsonb_array_length(coalesce(p->'category', '[]'::jsonb)) > 0 then 'j.company_category is not null and j.company_category = any(array(select jsonb_array_elements_text($1->''category'')))' end
    when 'country' then case when jsonb_array_length(coalesce(p->'country', '[]'::jsonb)) > 0 then 'j.countries && array(select jsonb_array_elements_text($1->''country''))' end
    when 'level' then case when jsonb_array_length(coalesce(p->'level', '[]'::jsonb)) > 0 then 'j.level = any(array(select jsonb_array_elements_text($1->''level'')))' end
    when 'years' then case when jsonb_array_length(coalesce(p->'years', '[]'::jsonb)) > 0 then 'j.years_bucket = any(array(select jsonb_array_elements_text($1->''years'')))' end
    when 'pay' then case when has_pay_filter then
      'case when j.pay_usd is null then coalesce(($1->>''nopay'')::boolean, false) else (coalesce($1->>''basis'', '''') = '''' or j.salary_basis = $1->>''basis'') and j.pay_usd >= coalesce(($1->>''minpay'')::int, 0) * 1000.0 end' end
    when 'company' then case when coalesce(p->>'company', '') <> '' then 'j.company_slug = $1->>''company''' end
    when 'company_id' then case when coalesce(p->>'company_id', '') <> '' then 'j.company_id = ($1->>''company_id'')::uuid' end
    when 'posted' then case when coalesce(p->>'posted', '') in ('24h', '7d', '30d') then
      'j.shown_at >= now() - (case $1->>''posted'' when ''24h'' then interval ''24 hours'' when ''7d'' then interval ''7 days'' else interval ''30 days'' end)' end
    when 'founding' then case when coalesce((p->>'founding')::boolean, false) then 'j.is_founding' end
    when 'salary' then case when coalesce((p->>'salary')::boolean, false) then '(j.salary_min is not null or j.salary_max is not null) and j.salary_currency is not null and j.salary_currency <> ''''' end
    when 'q' then case when coalesce(p->>'q', '') <> '' then
      'not exists (select 1 from unnest(regexp_split_to_array(lower(left($1->>''q'', 100)), ''\s+'')) t(w) where t.w <> '''' and strpos(lower(j.title || '' '' || j.company_name || '' '' || coalesce(j.location, '''') || '' '' || coalesce(j.company_category, '''')), t.w) = 0)' end
    when 'since' then case when coalesce(p->>'since', '') <> '' then 'j.shown_at > ($1->>''since'')::timestamptz' end
    when 'exclude_key' then case when coalesce(p->>'exclude_key', '') <> '' then 'j.card_key <> $1->>''exclude_key''' end
  end;
end $$;

create or replace function public.feed_where(p jsonb, skip text default null) returns text
  language sql immutable set search_path = public, pg_temp
as $$
  select coalesce(string_agg('(' || c || ')', ' and '), 'true')
    from (select public.feed_cond(p, n) as c
            from unnest(array['family','region','workplace','category','country','level','years','pay','company','company_id','posted','founding','salary','q','since','exclude_key']) n
           where n is distinct from skip) x
   where c is not null
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- All facet counts in ONE scan. Each row gets one true/false per filter; a facet counts the cards where every OTHER filter is true.
-- Returns {family:{v:n}, region, workplace, category, country, level, years, founding:n, salary:n}.
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.feed_facets(p jsonb) returns jsonb
  language plpgsql stable set search_path = public, pg_temp
as $$
declare
  fl text[] := array['family','region','workplace','category','country','level','years','founding','salary'];
  base text; flags text := ''; sel text := ''; n text; others text; out jsonb;
begin
  select coalesce(string_agg('(' || c || ')', ' and '), 'true') into base   -- the filters that are never skipped
    from (select public.feed_cond(p, x) as c from unnest(array['pay','company','company_id','posted','q','since','exclude_key']) x) y where c is not null;
  foreach n in array fl loop
    flags := flags || format(', coalesce((%s), false) as ok_%s', coalesce(public.feed_cond(p, n), 'true'), n);
  end loop;
  foreach n in array fl loop
    select string_agg('ok_' || o, ' and ') into others from unnest(fl) o where o <> n;
    if n in ('family','region','workplace','category','level','years') then
      sel := sel || format(' union all select %L, %s::text, count(distinct card_key) from m where %s and %s is not null group by 2', n, 'v_' || n, others, 'v_' || n);
    elsif n = 'country' then
      sel := sel || format(' union all select %L, c, count(distinct card_key) from m cross join lateral unnest(m.countries) c where %s group by 2', n, others);
    elsif n = 'founding' then
      sel := sel || format(' union all select %L, ''n'', count(distinct card_key) from m where %s and is_founding', n, others);
    else
      sel := sel || format(' union all select %L, ''n'', count(distinct card_key) from m where %s and has_salary', n, others);
    end if;
  end loop;
  execute format($f$
    with m as materialized (
      select j.card_key, j.countries, j.is_founding,
             (j.salary_min is not null or j.salary_max is not null) and j.salary_currency is not null and j.salary_currency <> '' as has_salary,
             j.role_family as v_family, j.region as v_region, nullif(j.workplace, 'unknown') as v_workplace, j.company_category as v_category,
             j.level as v_level, j.years_bucket as v_years
             %s
        from public.live_jobs j where %s),
    u as (select null::text as f, null::text as v, 0::bigint as n where false %s)
    select coalesce(jsonb_object_agg(f, o), '{}'::jsonb) from (
      select f, case when f in ('founding', 'salary') then to_jsonb(max(n)) else jsonb_object_agg(v, n) end as o from u group by f) z
  $f$, flags, base, sel) into out using p;
  return jsonb_build_object('family', coalesce(out->'family', '{}'), 'region', coalesce(out->'region', '{}'), 'workplace', coalesce(out->'workplace', '{}'),
    'category', coalesce(out->'category', '{}'), 'country', coalesce(out->'country', '{}'), 'level', coalesce(out->'level', '{}'), 'years', coalesce(out->'years', '{}'),
    'founding', coalesce(out->'founding', '0'), 'salary', coalesce(out->'salary', '0'));
end $$;

-- feed(): the facets come from the single pass.
create or replace function public.feed(p jsonb) returns jsonb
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
  facets jsonb; no_pay bigint := 0; cname text; sig jsonb;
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

  sig := public.feed_signals(array(select distinct cos[k] from unnest(shown_pos) k));
  -- items for the page, with each "+N more" row after the company's last shown card
  for i in 1..coalesce(cardinality(shown_pos), 0) loop
    card := public.feed_card(reps[shown_pos[i]], (select array_agg(x) from jsonb_array_elements_text(locs->(shown_pos[i] - 1)) x), sig);
    items := items || jsonb_build_array(jsonb_build_object('kind', 'job', 'card', card));
    cid := cos[shown_pos[i]]::text;
    if capped and more ? cid and (second->>cid)::int = shown_pos[i] then
      items := items || jsonb_build_array(jsonb_build_object('kind', 'more', 'company', card->'company', 'count', (more->>cid)::int));
    end if;
  end loop;

  facets := public.feed_facets(p);
  if has_pay_filter and not coalesce((p->>'nopay')::boolean, false) then
    no_pay := public.feed_count(p || '{"nopay": true}'::jsonb, null, 'no_pay');
  end if;
  if coalesce(p->>'company', '') <> '' then
    select j.company_name into cname from public.live_jobs j where j.company_slug = p->>'company' limit 1;
  end if;

  return jsonb_build_object('items', items, 'page', pg, 'pages', pages, 'total', total, 'facets', facets, 'noPay', no_pay, 'companyName', cname);
end $$;



-- ---------------------------------------------------------------------------------------------------------------------------
-- Company signals (distinct live roles, and those first listed in 30 days) for the companies on a page, computed ONCE per call instead of
-- once per card: feed_card(rep, locs, sig). The two-argument feed_card keeps working for single cards (job page, related roles).
-- ---------------------------------------------------------------------------------------------------------------------------
create function public.feed_signals(company_ids uuid[]) returns jsonb
  language sql stable set search_path = public, pg_temp
as $$
  select coalesce(jsonb_object_agg(company_id::text, jsonb_build_object('open_roles', open_roles, 'added_30d', added_30d)), '{}'::jsonb)
    from (select l.company_id, count(distinct l.card_key) as open_roles,
                 count(distinct l.card_key) filter (where l.shown_at >= now() - interval '30 days') as added_30d
            from public.live_jobs l where l.company_id = any(company_ids) group by l.company_id) s
$$;

create function public.feed_card(rep uuid, locs text[], sig jsonb) returns jsonb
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
      'open_roles', (sig->(c.id::text)->>'open_roles')::int, 'added_30d', (sig->(c.id::text)->>'added_30d')::int))
  from public.live_jobs j
  join public.companies c on c.id = j.company_id
 where j.id = rep
$$;


create or replace function public.feed_card(rep uuid, locs text[]) returns jsonb
  language sql stable set search_path = public, pg_temp
as $$ select public.feed_card(rep, locs, public.feed_signals(array(select company_id from public.live_jobs where id = rep))) $$;

-- Grants: private by default since 0016; these are read-only over data the caller may already read. refresh_pay_usd stays service-role only.
grant execute on function public.feed_cond(jsonb, text), public.feed_facets(jsonb), public.feed_signals(uuid[]), public.feed_card(uuid, text[], jsonb) to anon, authenticated;
revoke execute on function public.refresh_pay_usd() from public, anon, authenticated;

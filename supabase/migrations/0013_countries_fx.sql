-- DevGTM Jobs: Country filter and pay conversion.
-- jobs.countries: country names parsed from `location` at ingest (lib/countries.ts). 'Anywhere' marks roles open everywhere.
-- fx_rates: one row per currency, USD value of 1 unit, refreshed during ingest (frankfurter.app, ECB rates, no key).
-- Seniority needs no change: jobs.seniority already exists and is filled at ingest (the filter groups lead->senior, exec->leadership).
-- Additive. DEPLOY ORDER: apply BEFORE the app deploy (the feed query selects jobs.countries and reads fx_rates).

alter table public.jobs add column countries text[] not null default '{}';
create index jobs_countries_gin on public.jobs using gin (countries);

create table public.fx_rates (
  currency   text primary key check (currency ~ '^[A-Z]{3}$'),
  usd_per    numeric not null check (usd_per > 0),
  rate_date  date not null,
  fetched_at timestamptz not null default now()
);
alter table public.fx_rates enable row level security;
-- Public, non-sensitive reference data: anyone may read. No insert/update/delete policy exists, so only the service role (ingest) can write.
create policy fx_rates_read on public.fx_rates for select to anon, authenticated using (true);
grant select on public.fx_rates to anon, authenticated;
-- Belt and braces: RLS already blocks writes, and the grants no longer allow them either.
revoke insert, update, delete on public.fx_rates from anon, authenticated;

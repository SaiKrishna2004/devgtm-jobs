-- DevGTM Jobs: launch readiness.
-- 1. last_ingest_at(): the public /about page shows when the board was last refreshed. ingest_runs itself stays admin-only
--    (it holds error text); this function returns one timestamp and nothing else.
-- 2. Public 'logos' bucket: company logos cached during ingest so visitors never call a third party for a logo.
--    Public READ only (objects are served by URL). No insert/update/delete policy exists, so only the service role (ingest) writes.
--    Raster types only: no SVG, which can carry script when opened directly.
-- Additive. DEPLOY ORDER: apply BEFORE the app deploy (/about calls last_ingest_at()).

create or replace function public.last_ingest_at()
returns timestamptz language sql stable security definer set search_path = public as $$
  select max(finished_at) from public.ingest_runs
  where finished_at is not null and coalesce(jobs_seen, 0) > 0   -- a run that finished and kept jobs
$$;
revoke execute on function public.last_ingest_at() from public;
grant execute on function public.last_ingest_at() to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 262144, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/x-icon', 'image/vnd.microsoft.icon'])
on conflict (id) do nothing;

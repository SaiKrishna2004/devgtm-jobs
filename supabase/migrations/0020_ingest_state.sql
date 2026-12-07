-- 0020: less work per ingest run (FIX_QUEUE 38, Batch S step 1).
-- Measured 7 Dec 2026: fetching all 45 boards takes 31 s of a 250-305 s run; the rest is a Greenhouse pay lookup per job without a
-- stored figure and a logo refresh per company, both on every run. This adds the state that lets a run skip work that cannot have changed:
--   board_state          one row per company: a hash of the board's content (unchanged board = nothing to do), when it was checked,
--                        and its health (consecutive failures, last error, last duration) for the admin "3 failures in a row" flag.
--   jobs.content_hash    hash of one job's own content; a pay lookup is repeated only when it changes.
--   jobs.pay_checked_at  when pay was last looked up; a job with no pay is rechecked weekly, not every run.
--   companies.logo_checked_at  logos are refreshed when missing or older than 7 days.
-- Written by the ingest (service role). Only admins can read board_state; nobody can write it through the API.

create table public.board_state (
  company_id           uuid primary key references public.companies(id) on delete cascade,
  content_hash         text,
  listing_count        integer not null default 0 check (listing_count >= 0),
  kept_count           integer not null default 0 check (kept_count >= 0),       -- GTM roles kept from this board on its last full run
  rejected_title       integer not null default 0 check (rejected_title >= 0),   -- so a skipped (unchanged) board still adds to the run's totals
  rejected_url         integer not null default 0 check (rejected_url >= 0),
  last_checked_at      timestamptz,
  last_changed_at      timestamptz,
  last_ok_at           timestamptz,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  last_error           text check (char_length(last_error) <= 300),
  last_duration_ms     integer check (last_duration_ms >= 0)
);
alter table public.board_state enable row level security;
create policy board_state_admin_read on public.board_state for select to authenticated using ((select public.is_admin()));
revoke all on public.board_state from anon, authenticated;
grant select on public.board_state to authenticated;

alter table public.jobs
  add column content_hash   text,
  add column pay_checked_at timestamptz;

alter table public.companies
  add column logo_checked_at timestamptz;

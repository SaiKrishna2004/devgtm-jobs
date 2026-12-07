-- DevGTM Jobs: Supabase Security Advisor, lints 0028 / 0029 (SECURITY DEFINER functions callable through /rest/v1/rpc).
-- Trigger functions and one policy helper were callable by anon / signed-in users because Postgres grants EXECUTE to PUBLIC
-- by default. Nobody should call them over the API. Triggers do not need EXECUTE to fire, so revoking changes no behaviour.
-- Additive and safe to re-run. No data touched.
--
-- Deliberately NOT revoked (they are the API, or RLS needs them):
--   anon + authenticated : confirm_subscription, unsubscribe (token-based), closed_job_stub, last_ingest_at   -> public pages/links
--   anon + authenticated : is_admin, company_listed  -> called inside the jobs_read / companies_read policies, which anon evaluates
--                          (is_admin only ever answers about the caller; company_listed only about public data)
--   authenticated        : admin_* (each checks is_admin() inside), my_applications, my_saved_jobs, set_application_status,
--                          admin_pending_count, poster_owns_domain (used by policies for signed-in users)

-- 1. Trigger-only functions: no RPC access for anyone.
revoke execute on function public.block_suppressed_signup()    from public, anon, authenticated;
revoke execute on function public.cap_direct_posts()           from public, anon, authenticated;
revoke execute on function public.guard_company_update()       from public, anon, authenticated;
revoke execute on function public.guard_direct_jobs()          from public, anon, authenticated;
revoke execute on function public.handle_new_user()            from public, anon, authenticated;
revoke execute on function public.hold_duplicate_direct_post() from public, anon, authenticated;

-- rls_auto_enable() is an event-trigger helper Supabase created in the project, not one of our migrations: guard for databases without it.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- 2. poster_owns_domain: only policies and triggers for signed-in users use it. Anonymous visitors never evaluate it.
revoke execute on function public.poster_owns_domain(uuid) from public, anon;
grant  execute on function public.poster_owns_domain(uuid) to authenticated;

-- 3. From now on a function we create is private until a migration grants it on purpose (every RPC above already has an explicit grant).
-- (Two statements: Postgres's built-in "PUBLIC may execute" default is only removable without IN SCHEMA. service_role keeps its
-- default grant, so server-side calls through the admin client are unaffected.)
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

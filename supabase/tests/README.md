# Database tests

**Quickest way: `npm run test:sql`.** It runs every migration and every test file in order on an in-memory Postgres (PGlite),
needs no credentials, prints a summary, and exits 1 on any `(bad)` (NOTICE or result row) or SQL error. CI runs it on every push.
The psql route below does the same on a real local Postgres.

Proves the security and "never twice" rules on plain Postgres, before anything touches Supabase.
```bash
createdb devgtm_test
psql -d devgtm_test -f supabase/tests/00_local_stub.sql \
  -f supabase/migrations/0001_init.sql -f supabase/migrations/0002_suppression.sql -f supabase/migrations/0003_niche_features.sql -f supabase/migrations/0004_security.sql -f supabase/migrations/0005_closed_job_stub.sql -f supabase/migrations/0006_freemail.sql -f supabase/migrations/0007_reopen.sql -f supabase/migrations/0008_edit_review.sql -f supabase/migrations/0009_admin.sql -f supabase/migrations/0010_applications_status.sql -f supabase/migrations/0011_application_rules.sql -f supabase/migrations/0012_salary_basis.sql -f supabase/migrations/0013_countries_fx.sql -f supabase/migrations/0014_launch_readiness.sql -f supabase/migrations/0015_saved_searches.sql -f supabase/migrations/0016_advisor_function_grants.sql -f supabase/migrations/0017_revoke_unused_subscription_rpcs.sql -f supabase/migrations/0018_accounts.sql -f supabase/migrations/0019_profile_country.sql -f supabase/migrations/0020_ingest_state.sql -f supabase/migrations/0021_feed_in_postgres.sql -f supabase/migrations/0022_feed_speed.sql -f supabase/migrations/0023_more_ats.sql -f supabase/migrations/0024_jobs_source_ats.sql -f supabase/migrations/0025_admin_console_v2.sql
psql -d devgtm_test -f supabase/tests/01_rls_checks.sql -f supabase/tests/02_suppression_checks.sql -f supabase/tests/03_security_checks.sql -f supabase/tests/04_closed_stub_checks.sql -f supabase/tests/05_freemail_checks.sql -f supabase/tests/06_reopen_checks.sql -f supabase/tests/07_edit_review_checks.sql -f supabase/tests/08_admin_checks.sql -f supabase/tests/09_applications_status_checks.sql -f supabase/tests/10_application_rules_checks.sql -f supabase/tests/11_countries_fx_checks.sql -f supabase/tests/16_board_state_checks.sql -f supabase/tests/17_feed_checks.sql -f supabase/tests/18_feed_speed_checks.sql -f supabase/tests/19_more_ats_checks.sql -f supabase/tests/20_admin_v2_checks.sql
```
Every line that starts with `NOTICE: blocked ok` is an attack that was refused. Any `(bad)` line is a failure, in the NOTICE lines AND in the result rows (`verdict` column); scan both.
A blocked UPDATE/DELETE that matches zero rows is not proof of a block: every such check also asserts the data is unchanged afterwards.

Tests are LOCAL ONLY (00_local_stub.sql fakes the auth and storage schemas, and every file inserts rows). Never run them against Supabase.

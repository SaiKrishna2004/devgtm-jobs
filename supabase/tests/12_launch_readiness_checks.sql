-- Run after 01-11 and migration 0014 on the same LOCAL test database. LOCAL ONLY.
-- Proves: last_ingest_at() is public and returns only a timestamp; ingest_runs stays unreadable; the logos bucket is not writable by anon/signed-in users.
reset role;
insert into ingest_runs(started_at, finished_at, jobs_seen, errors) values (now() - interval '2 hours', now() - interval '1 hour', 1400, '[]'::jsonb);
insert into ingest_runs(started_at, finished_at, jobs_seen, errors) values (now() - interval '30 minutes', null, null, null);

set role anon;
select 'anon calls last_ingest_at' as case, (last_ingest_at() is not null) as has_time, case when last_ingest_at() > now() - interval '2 hours' then 'ok' else '(bad)' end as verdict;
do $$ declare n int; begin select count(*) into n from ingest_runs; if n > 0 then raise notice 'ANON READ INGEST_RUNS (bad): % rows', n; else raise notice 'blocked ok: anon sees 0 ingest_runs rows'; end if; exception when others then raise notice 'blocked ok: anon cannot read ingest_runs'; end $$;
do $$ begin insert into storage.objects(bucket_id, name) values ('logos', 'evil.png'); raise notice 'ANON WROTE TO LOGOS (bad)'; exception when others then raise notice 'blocked ok: anon cannot write to logos'; end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
do $$ begin insert into storage.objects(bucket_id, name) values ('logos', 'evil2.png'); raise notice 'SIGNED-IN USER WROTE TO LOGOS (bad)'; exception when others then raise notice 'blocked ok: signed-in cannot write to logos'; end $$;
reset role;

select 'logos bucket is public, raster only, small' as case, public, file_size_limit, case when public and file_size_limit <= 262144 and not ('image/svg+xml' = any(allowed_mime_types)) then 'ok' else '(bad)' end as verdict from storage.buckets where id = 'logos';

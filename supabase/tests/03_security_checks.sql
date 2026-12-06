-- Run after 01 and 02 on the same local database.
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
do $$ begin insert into applications(job_id,name,email) values (gen_random_uuid(),'A','a@a.com'); raise notice 'ANON INSERT ALLOWED (bad)'; exception when others then raise notice 'blocked ok: anon cannot write applications directly'; end $$;
do $$ begin insert into subscribers(email) values ('q@q.com'); raise notice 'ANON INSERT ALLOWED (bad)'; exception when others then raise notice 'blocked ok: anon cannot write subscribers directly'; end $$;
do $$ begin perform check_rate_limit('k',1,interval '1 hour'); raise notice 'ANON CAN CALL RATE LIMITER (bad)'; exception when others then raise notice 'blocked ok: rate limiter is server-only'; end $$;
do $$ begin perform purge_old_data(); raise notice 'ANON CAN PURGE (bad)'; exception when others then raise notice 'blocked ok: purge is server-only'; end $$;
reset role;
update companies set opted_out=false where slug='supabase';
-- server-side (service role bypasses RLS): rate limit works
select check_rate_limit('ip:abc:apply', 2, interval '1 hour') as first, check_rate_limit('ip:abc:apply', 2, interval '1 hour') as second, check_rate_limit('ip:abc:apply', 2, interval '1 hour') as third_should_be_false;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
update companies set logo_url='https://evil.example/x.png', opted_out=false where slug='supabase';
select logo_url is null as logo_unchanged from companies where slug='supabase';
do $$ begin insert into jobs(company_id,source,external_id,title,role_family) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','x','AE','sales'); raise notice 'SHORT TITLE ALLOWED (bad)'; exception when others then raise notice 'blocked ok: title length check'; end $$;

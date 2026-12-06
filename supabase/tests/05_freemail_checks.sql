-- Run after 01-04 on the same LOCAL test database (it reuses ana@supabase.com / the Supabase company from 01).
-- LOCAL ONLY: it inserts rows and relies on the fake auth schema from 00_local_stub.sql. Never run it in production.
reset role;
insert into auth.users(id,email) values ('33333333-3333-3333-3333-333333333333','gus@gmail.com');

-- A legacy free-mail company row, as it existed in production before 0006 (insert with the guard trigger off).
alter table companies disable trigger companies_block_freemail;
insert into companies(id,slug,name,domain,created_by) values ('bbbbbbbb-0000-0000-0000-000000000009','legacy-gmail','Legacy Gmail','gmail.com','33333333-3333-3333-3333-333333333333');
alter table companies enable trigger companies_block_freemail;

set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false), set_config('request.jwt.claims','{"email":"gus@gmail.com"}',false);

-- 1. A Gmail user cannot create a gmail.com company (direct REST path, own session).
do $$ begin
  insert into companies(slug,name,domain,created_by) values ('gm','GM','gmail.com','33333333-3333-3333-3333-333333333333');
  raise notice 'GMAIL COMPANY ALLOWED (bad)';
exception when others then raise notice 'blocked ok: free-mail company insert (%)', sqlerrm; end $$;

-- 2. Same for a work-looking email on a free-mail domain, and for upper-case or padded variants.
do $$ begin
  insert into companies(slug,name,domain,created_by) values ('gm2','GM2','Gmail.com','33333333-3333-3333-3333-333333333333');
  raise notice 'GMAIL COMPANY (CASE) ALLOWED (bad)';
exception when others then raise notice 'blocked ok: free-mail company insert, upper case'; end $$;

-- 3. Editing a company's domain to a free-mail domain is refused.
insert into companies(id,slug,name,domain,created_by) values ('bbbbbbbb-0000-0000-0000-000000000001','newco','NewCo','newco.dev','33333333-3333-3333-3333-333333333333');
do $$ begin
  update companies set domain = 'yahoo.com' where slug = 'newco';
  raise notice 'DOMAIN EDIT TO FREE-MAIL ALLOWED (bad)';
exception when others then raise notice 'blocked ok: domain edit to free-mail'; end $$;

-- 4. A Gmail user posting for their own new company gets 'pending', never 'live'.
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('bbbbbbbb-0000-0000-0000-000000000001','direct','ignored','Account Executive','sales','remote');
select 'new company, gmail user' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title = 'Account Executive';

-- 5. A Gmail user posting for a LEGACY gmail.com company row (the production hole) gets 'pending', never 'live'.
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('bbbbbbbb-0000-0000-0000-000000000009','direct','ignored','Legacy Gmail Job','sales','remote');
select 'legacy gmail.com company' as case, status, case when status = 'pending' then 'ok' else '(bad)' end as verdict from jobs where title = 'Legacy Gmail Job';

-- 6. A work-domain user still goes live for their own company.
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claims','{"email":"ana@supabase.com"}',false);
insert into jobs(company_id,source,external_id,title,role_family,workplace) values ('aaaaaaaa-0000-0000-0000-000000000001','direct','ignored','Free-mail Control Role','sales','remote');
select 'work domain, matching company' as case, status, case when status = 'live' then 'ok' else '(bad)' end as verdict from jobs where title = 'Free-mail Control Role';

-- 7. The server (no user, e.g. ingest or the SQL editor) is held to the same rule.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
do $$ begin
  insert into companies(slug,name,domain) values ('srv','Srv','outlook.com');
  raise notice 'SERVER FREE-MAIL COMPANY ALLOWED (bad)';
exception when others then raise notice 'blocked ok: server-side free-mail company insert'; end $$;

-- 8. Existing legacy rows can still be administered (opt-out is not blocked by the domain rule).
update companies set opted_out = true where slug = 'legacy-gmail';
select 'legacy row still editable' as case, opted_out, case when opted_out then 'ok' else '(bad)' end as verdict from companies where slug = 'legacy-gmail';

-- 9. The function itself.
select 'is_free_email_domain' as case, public.is_free_email_domain('Gmail.com') and public.is_free_email_domain('rediffmail.com') and not public.is_free_email_domain('supabase.com') as ok;

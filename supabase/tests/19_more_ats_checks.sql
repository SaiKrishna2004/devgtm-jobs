-- Run after 01-18 and migration 0023 on the same LOCAL test database. LOCAL ONLY.
-- Proves: a company can use the two new ATS values, an unknown one is still refused, and existing values still work.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into companies(slug, name, domain, ats, ats_slug, devtool_verified) values
  ('ats19-sr', 'Ats19 SR', 'ats19-sr.dev', 'smartrecruiters', 'Ats19', true),
  ('ats19-rt', 'Ats19 RT', 'ats19-rt.dev', 'recruitee', 'ats19', true),
  ('ats19-lv', 'Ats19 LV', 'ats19-lv.dev', 'lever', 'ats19', true);
select 'new and old ATS values are accepted' as case, count(*) as rows, case when count(*) = 3 then 'ok' else '(bad)' end as verdict from companies where slug like 'ats19-%';
do $$ begin insert into companies(slug, name, domain, ats, devtool_verified) values ('ats19-bad', 'Bad', 'ats19-bad.dev', 'evilats', true); raise notice 'UNKNOWN ATS ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: unknown ats refused'; end $$;
do $$ begin insert into companies(slug, name, domain, ats, devtool_verified) values ('ats19-wk', 'Wk', 'ats19-wk.dev', 'workable', true); raise notice 'WORKABLE ACCEPTED BEFORE ITS ADAPTER EXISTS (bad)'; exception when check_violation then raise notice 'blocked ok: workable not yet allowed'; end $$;

-- The job rows those companies write must be accepted too (0024), and an unknown source is still refused.
insert into jobs(company_id, source, external_id, title, role_family, status)
  select id, 'recruitee', 'x1', 'Account Executive', 'sales', 'live' from companies where slug = 'ats19-rt';
insert into jobs(company_id, source, external_id, title, role_family, status)
  select id, 'smartrecruiters', 'x2', 'Account Executive', 'sales', 'live' from companies where slug = 'ats19-sr';
select 'jobs from the new ATS values are accepted' as case, count(*) as rows, case when count(*) = 2 then 'ok' else '(bad)' end as verdict from jobs where company_id in (select id from companies where slug in ('ats19-rt', 'ats19-sr'));
do $$ declare c uuid; begin select id into c from companies where slug = 'ats19-lv'; insert into jobs(company_id, source, external_id, title, role_family, status) values (c, 'evilats', 'x3', 'AE', 'sales', 'live'); raise notice 'UNKNOWN JOB SOURCE ACCEPTED (bad)'; exception when check_violation then raise notice 'blocked ok: unknown job source refused'; end $$;

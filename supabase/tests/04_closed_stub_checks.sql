-- Run after 03_security_checks.sql. The closed stub leaks only id/title/family/company; other statuses return nothing.
reset role;
create temp table t_ids as
  with c as (select id from companies where not opted_out limit 1),
  a as (insert into jobs(company_id,source,external_id,title,role_family,workplace,status,description_html,apply_url)
        select id,'ashby','closed-1','Closed AE','sales','remote','closed','<p>secret</p>','https://x.example/a' from c returning id),
  b as (insert into jobs(company_id,source,external_id,title,role_family,workplace,status)
        select id,'ashby','rejected-1','Rejected AE','sales','remote','rejected' from c returning id)
  select (select id from a) as closed_id, (select id from b) as rejected_id;
grant select on t_ids to anon;
set role anon;
select count(*) as closed_stub_rows_expect_1 from closed_job_stub((select closed_id from t_ids));
select count(*) as rejected_stub_rows_expect_0 from closed_job_stub((select rejected_id from t_ids));
do $$ begin perform description_html from jobs where status='closed'; raise notice 'direct closed read: % rows (expect 0)', (select count(*) from jobs where status='closed'); end $$;
reset role;

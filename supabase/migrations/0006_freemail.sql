-- DevGTM Jobs: personal-mail domains can never "own" a company.
-- Before this, a signed-in user with a Gmail address could call Supabase REST with their own session, insert a company
-- with domain gmail.com (companies_insert allows created_by = auth.uid()) and a job for it, and poster_owns_domain()
-- saw "email at gmail.com, company at gmail.com" and published the job live. The app layer blocks this too
-- (lib/post-schema.ts), but the rule must live in Postgres because the browser can skip our server code.
-- KEEP THIS LIST IDENTICAL to FREE_MAIL in lib/post-schema.ts (lib/post-schema.test.ts compares them).

-- 1. The list, in one place.
create or replace function public.is_free_email_domain(p_domain text)
returns boolean language sql immutable as $$
  select lower(trim(coalesce(p_domain, ''))) = any (array[
    'gmail.com','googlemail.com','outlook.com','hotmail.com','live.com','msn.com','yahoo.com','ymail.com',
    'icloud.com','me.com','mac.com','proton.me','protonmail.com','pm.me','aol.com','gmx.com','gmx.net',
    'mail.com','zoho.com','yandex.com','hey.com','fastmail.com','tutanota.com','qq.com','163.com','126.com',
    'naver.com','rediffmail.com'
  ]);
$$;

-- 2. Ownership: a free-mail email never proves ownership of anything.
create or replace function public.poster_owns_domain(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.companies c
    where c.id = p_company
      and lower(split_part(coalesce(auth.jwt()->>'email',''), '@', 2)) <> ''
      and not public.is_free_email_domain(split_part(auth.jwt()->>'email', '@', 2))
      and not public.is_free_email_domain(c.domain)
      and (lower(split_part(auth.jwt()->>'email', '@', 2)) = lower(c.domain)
           or lower(split_part(auth.jwt()->>'email', '@', 2)) like '%.' || lower(c.domain))
  );
$$;

-- 3. No company can have a free-mail domain: not on insert, not by editing the domain later.
--    (Existing rows are left alone so an admin can still opt them out or delete them; only creating or changing
--    the domain is refused. This applies to every role, including the service role.)
create or replace function public.block_free_email_company()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_free_email_domain(new.domain)
     and (tg_op = 'INSERT' or new.domain is distinct from old.domain) then
    raise exception 'A company domain cannot be a personal email provider';
  end if;
  return new;
end $$;
create trigger companies_block_freemail
  before insert or update on public.companies
  for each row execute function public.block_free_email_company();

-- 4. Cleanup of what the old rule let through. Nothing is deleted.
--    Direct jobs of a free-mail company go back to the review queue; the company row is kept (and annotated)
--    so an admin can decide what to do with it.
update public.jobs j set status = 'pending'
from public.companies c
where c.id = j.company_id and j.source = 'direct' and j.status = 'live' and public.is_free_email_domain(c.domain);

update public.companies
set verification_notes = trim(both ' ' from coalesce(verification_notes, '') || ' [0006] Free-mail domain: not a real company, jobs held for review.')
where public.is_free_email_domain(domain) and coalesce(verification_notes, '') not like '%[0006]%';

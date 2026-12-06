-- Phase 4: old job links keep working. Closed jobs stay hidden from the anon key (RLS), but a tiny
-- security-definer function returns the minimum needed for "This role has closed": id, title, company, family.
-- No description, no apply_url. Rejected/pending jobs and opted-out companies return nothing.
create or replace function public.closed_job_stub(p_id uuid)
returns table (id uuid, title text, role_family text, company_id uuid, company_name text, company_slug text)
language sql stable security definer set search_path = public as $$
  select j.id, j.title, j.role_family, c.id, c.name, c.slug
  from public.jobs j join public.companies c on c.id = j.company_id
  where j.id = p_id and j.status = 'closed' and not c.opted_out;
$$;
revoke execute on function public.closed_job_stub(uuid) from public;
grant execute on function public.closed_job_stub(uuid) to anon, authenticated;

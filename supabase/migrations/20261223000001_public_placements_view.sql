-- Website reads only safe columns of consented placements; salary, LinkedIn and account links stay admin-only.
drop policy "public placements readable" on public.placements;
revoke select on public.placements from anon;
create view public.public_placements with (security_invoker = false) as
  select name, company, role, kind, offer_date, course_id from public.placements where public;
grant select on public.public_placements to anon, authenticated;

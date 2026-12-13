-- Company logo per placement, shown on the company chips and student cards.
alter table public.placements add column company_logo_url text check (company_logo_url ~ '^https?://');
drop view if exists public.public_placements;
create view public.public_placements with (security_invoker = false) as
  select p.name, p.company, p.role, p.kind, p.offer_date, p.course_id, p.photo_url, p.company_logo_url, c.title as course_title
  from public.placements p left join public.courses c on c.id = p.course_id
  where p.public;
grant select on public.public_placements to anon, authenticated;

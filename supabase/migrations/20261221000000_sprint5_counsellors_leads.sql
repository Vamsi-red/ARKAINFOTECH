-- Sprint 5: counsellor role, lost reasons, hot (checkout) leads, course SEO.
alter type public.app_role add value if not exists 'counsellor';

-- role compared as text so this works in the same migration that adds the enum value
create or replace function public.is_counsellor() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and not is_demo);
$$;
create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor') and not is_demo);
$$;
revoke execute on function public.is_counsellor() from public, anon;
revoke execute on function public.is_team() from public, anon;
grant execute on function public.is_counsellor(), public.is_team() to authenticated;

alter table public.enquiries
  add column lost_reason text check (lost_reason in ('price', 'timing', 'competitor', 'no_response', 'not_eligible', 'not_interested', 'other')),
  add column hot boolean not null default false;

-- counsellors work their own leads and can pick up unassigned ones
create policy "counsellor leads read" on public.enquiries for select using (public.is_counsellor() and (owner_id = (select auth.uid()) or owner_id is null));
create policy "counsellor leads update" on public.enquiries for update
  using (public.is_counsellor() and (owner_id = (select auth.uid()) or owner_id is null))
  with check (public.is_counsellor() and (owner_id = (select auth.uid()) or owner_id is null));
create policy "counsellor templates read" on public.message_templates for select using (public.is_counsellor());
-- team members can see each other's names (lead owners, assignment lists)
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor'));

alter table public.courses add column seo_title text check (char_length(seo_title) <= 70), add column seo_description text check (char_length(seo_description) <= 170);

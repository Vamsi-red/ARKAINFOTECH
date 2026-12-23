-- Sales hierarchy: BDA → Team Leader → Senior Team Leader → Sales Manager → Admin.
-- Still counsellor accounts; the level and the reporting line decide whose leads and numbers each person sees:
-- their own plus everyone below them. A Sales Manager reports to Admin (reports_to = null).
alter table public.profiles
  add column if not exists sales_level text not null default 'bda' check (sales_level in ('bda', 'tl', 'stl', 'sm')),
  add column if not exists reports_to uuid references public.profiles on delete set null check (reports_to <> id);

-- today's team leads become Team Leaders; is_team_lead stays, kept equal to "level above BDA" by the app
update public.profiles set sales_level = 'tl' where is_team_lead and sales_level = 'bda';

-- only admins may change roles, levels or reporting lines (people may set their own leave)
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to then
      raise exception 'Only admins can change roles';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

-- the signed-in salesperson and everyone below them (union stops on any loop in the reporting lines)
create or replace function public.my_sales_tree() returns uuid[] language sql stable security definer set search_path = '' as $$
  with recursive t(id) as (
    select id from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and not is_demo
    union
    select p.id from public.profiles p join t on p.reports_to = t.id where p.role::text = 'counsellor'
  ) select coalesce(array_agg(id), '{}') from t;
$$;
revoke execute on function public.my_sales_tree() from public, anon;
grant execute on function public.my_sales_tree() to authenticated;

-- a leader = any level above BDA
create or replace function public.is_sales_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and sales_level <> 'bda' and not is_demo);
$$;

-- leaders see and reassign the leads of their own tree (was: every lead)
drop policy if exists "sales lead leads read" on public.enquiries;
drop policy if exists "sales lead leads update" on public.enquiries;
create policy "sales lead leads read" on public.enquiries for select using (public.is_sales_lead() and owner_id = any (public.my_sales_tree()));
create policy "sales lead leads update" on public.enquiries for update
  using (public.is_sales_lead() and owner_id = any (public.my_sales_tree()))
  with check (public.is_sales_lead() and (owner_id = any (public.my_sales_tree()) or owner_id is null));

create index if not exists profiles_reports_to_idx on public.profiles (reports_to) where reports_to is not null;

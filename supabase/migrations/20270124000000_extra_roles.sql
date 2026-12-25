-- More than one role: a person keeps one main role (the portal they land in) and admins can give them extra areas.
-- Sales (counsellor) and admin stay main roles only: the sales hierarchy and lead rules depend on them.
-- Extras count only while the main role is a team role, so a removed person (role 'student') loses them too.
alter table public.profiles add column if not exists extra_roles text[] not null default '{}';
alter table public.profiles drop constraint if exists profiles_extra_roles_check;
alter table public.profiles add constraint profiles_extra_roles_check
  check (extra_roles <@ array['manager', 'trainer', 'hr', 'accounts', 'placement', 'operations']::text[]);

create or replace function public.is_hr() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'hr') or (role::text <> 'student' and 'hr' = any(extra_roles))));
$$;
create or replace function public.is_finance() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'accounts') or (role::text <> 'student' and 'accounts' = any(extra_roles))));
$$;
create or replace function public.is_placement() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'placement') or (role::text <> 'student' and 'placement' = any(extra_roles))));
$$;
create or replace function public.is_ops() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'operations') or (role::text <> 'student' and 'operations' = any(extra_roles))));
$$;
create or replace function public.is_editor() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'manager') or (role::text <> 'student' and 'manager' = any(extra_roles))));
$$;
create or replace function public.is_content_reader() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid())
    and (role::text in ('admin', 'manager') or (role::text <> 'student' and 'manager' = any(extra_roles))));
$$;

-- Company documents: HR, Operations and Placements (main role or extra area), and department heads for their department.
drop policy if exists "work files docs add" on storage.objects;
create policy "work files docs add" on storage.objects for insert to public with check (
  bucket_id = 'work-files' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' and (
    ((storage.foldername(name))[1] = 'docs' and (public.is_hr() or public.is_ops() or public.is_placement()
      or exists (select 1 from public.departments where head_id = (select auth.uid()))))
    or ((storage.foldername(name))[1] = any (array['purchases', 'issues']) and public.is_team())
  )
);

-- Only admins change roles, now including extra areas.
create or replace function public.guard_profile_role()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to or new.extra_roles is distinct from old.extra_roles then
      raise exception 'Only admins can change roles';
    end if;
    if not public.is_hr() and (new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status) then
      raise exception 'Only admins and HR can change employee details';
    end if;
    if (select auth.uid()) <> old.id and (new.full_name is distinct from old.full_name or new.phone is distinct from old.phone or new.on_leave is distinct from old.on_leave
      or new.email_alerts is distinct from old.email_alerts or new.daily_email is distinct from old.daily_email or new.class_reminders is distinct from old.class_reminders) then
      raise exception 'Only admins can change someone else''s profile';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $function$;

-- Organisation foundation: departments (each with an optional head) and employee details on every staff profile.
-- "Reports to" (profiles.reports_to) already exists from the sales hierarchy and now applies to all staff.
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 60),
  head_id uuid references public.profiles on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.departments enable row level security;
drop policy if exists "team departments read" on public.departments;
drop policy if exists "admin departments write" on public.departments;
create policy "team departments read" on public.departments for select using (public.is_team());
create policy "admin departments write" on public.departments for all using (public.is_admin()) with check (public.is_admin());
drop trigger if exists departments_history on public.departments;
create trigger departments_history after insert or update or delete on public.departments for each row execute function public.log_change();

insert into public.departments (name, sort_order) values
  ('Sales', 1), ('Academics', 2), ('Content', 3), ('HR', 4), ('Operations', 5), ('Finance', 6), ('Placements', 7), ('Marketing', 8)
on conflict (name) do nothing;

alter table public.profiles
  add column if not exists employee_code text unique check (employee_code is null or employee_code ~ '^[A-Za-z0-9-]{1,20}$'),
  add column if not exists department_id uuid references public.departments on delete set null,
  add column if not exists designation text check (designation is null or length(designation) <= 80),
  add column if not exists joined_on date,
  add column if not exists employment_type text not null default 'full_time' check (employment_type in ('full_time', 'part_time', 'intern', 'contract')),
  add column if not exists employment_status text not null default 'active' check (employment_status in ('probation', 'active', 'notice'));
create index if not exists profiles_department_idx on public.profiles (department_id) where department_id is not null;

-- existing staff: an employee ID in joining order (ARK0001…), joined on their account date, and a department by role
with s as (select id, row_number() over (order by created_at, id) n from public.profiles where role::text <> 'student' and employee_code is null)
update public.profiles p set employee_code = 'ARK' || lpad(((select count(*) from public.profiles where employee_code is not null) + s.n)::text, 4, '0'),
  joined_on = coalesce(p.joined_on, (p.created_at at time zone 'Asia/Kolkata')::date)
from s where p.id = s.id;
update public.profiles p set department_id = d.id from public.departments d
where p.department_id is null and d.name = case p.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' end;

create sequence if not exists public.employee_code_seq;
select setval('public.employee_code_seq', (select count(*) from public.profiles where employee_code is not null) + 1, false);

-- someone joining the team (role leaves 'student') gets the next free employee ID, today as joining date and a department by role.
-- Named to run after profiles_guard (triggers fire in name order), so the guard only judges what the user sent.
create or replace function public.stamp_staff_details() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role::text <> 'student' and old.role::text = 'student' then
    if new.employee_code is null then
      loop
        new.employee_code := 'ARK' || lpad(nextval('public.employee_code_seq')::text, 4, '0');
        exit when not exists (select 1 from public.profiles where employee_code = new.employee_code);
      end loop;
    end if;
    new.joined_on := coalesce(new.joined_on, (now() at time zone 'Asia/Kolkata')::date);
    if new.department_id is null then
      select id into new.department_id from public.departments
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' end;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.stamp_staff_details() from public, anon, authenticated;
drop trigger if exists profiles_staff_details on public.profiles;
create trigger profiles_staff_details before update on public.profiles for each row execute function public.stamp_staff_details();

-- only admins may change roles, levels, reporting lines or employee details (people may set their own leave)
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to
      or new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status then
      raise exception 'Only admins can change roles';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

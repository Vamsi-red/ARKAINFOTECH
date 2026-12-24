-- HR v1: an HR role (portal /hr), staff check-in/out, leave requests (employee → reporting manager → HR), and holidays.
-- Employees never write these tables directly: the app checks each step and writes with the service key.
-- (role::text comparisons, because a new enum value can't be used in the transaction that adds it.)
alter type public.app_role add value if not exists 'hr';

-- HR is part of the team: sees staff profiles and departments like everyone on the team
create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr') and not is_demo);
$$;
drop policy if exists "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr'));

create or replace function public.is_hr() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'hr') and not is_demo);
$$;
revoke execute on function public.is_hr() from public, anon;
grant execute on function public.is_hr() to authenticated;

-- HR keeps employee details (ID, department, designation, joining date, type, status) of team members;
-- roles, sales levels and reporting lines stay with admins
drop policy if exists "hr staff update" on public.profiles;
create policy "hr staff update" on public.profiles for update using (public.is_hr() and role::text <> 'student') with check (public.is_hr() and role::text <> 'student');
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to then
      raise exception 'Only admins can change roles';
    end if;
    if not public.is_hr() and (new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status) then
      raise exception 'Only admins and HR can change employee details';
    end if;
    if (select auth.uid()) <> old.id and (new.full_name is distinct from old.full_name or new.phone is distinct from old.phone or new.on_leave is distinct from old.on_leave) then
      raise exception 'Only admins can change someone else''s profile';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

-- new HR team members land in the HR department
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
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' when 'hr' then 'HR' end;
    end if;
  end if;
  return new;
end $$;

-- one row per person per working day: check-in / check-out times (IST day), work from home, HR's note on corrections
create table if not exists public.staff_attendance (
  user_id uuid not null references public.profiles on delete cascade,
  day date not null,
  check_in timestamptz,
  check_out timestamptz check (check_out is null or check_in is null or check_out >= check_in),
  wfh boolean not null default false,
  note text check (note is null or length(note) <= 300),
  edited_by uuid references public.profiles on delete set null,
  primary key (user_id, day)
);
alter table public.staff_attendance enable row level security;
drop policy if exists "own attendance read" on public.staff_attendance;
drop policy if exists "hr attendance" on public.staff_attendance;
create policy "own attendance read" on public.staff_attendance for select using (user_id = (select auth.uid()));
create policy "hr attendance" on public.staff_attendance for all using (public.is_hr()) with check (public.is_hr());
create index if not exists staff_attendance_day_idx on public.staff_attendance (day);

-- leave: waits for the reporting manager ('manager'), then HR ('hr'); someone reporting straight to Admin goes to HR
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('casual', 'sick', 'earned', 'unpaid', 'wfh')),
  from_day date not null,
  to_day date not null check (to_day >= from_day),
  half_day boolean not null default false check (not half_day or from_day = to_day),
  days numeric(4, 1) not null check (days > 0),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'hr' check (status in ('manager', 'hr', 'approved', 'rejected', 'cancelled')),
  manager_id uuid references public.profiles on delete set null,
  manager_at timestamptz,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now()
);
alter table public.leave_requests enable row level security;
drop policy if exists "own leave read" on public.leave_requests;
drop policy if exists "manager leave read" on public.leave_requests;
drop policy if exists "hr leave" on public.leave_requests;
create policy "own leave read" on public.leave_requests for select using (user_id = (select auth.uid()));
create policy "manager leave read" on public.leave_requests for select using (manager_id = (select auth.uid()));
create policy "hr leave" on public.leave_requests for all using (public.is_hr()) with check (public.is_hr());
create index if not exists leave_requests_user_idx on public.leave_requests (user_id, from_day);
create index if not exists leave_requests_open_idx on public.leave_requests (status) where status in ('manager', 'hr');
drop trigger if exists leave_requests_history on public.leave_requests;
create trigger leave_requests_history after insert or update or delete on public.leave_requests for each row execute function public.log_change();

create table if not exists public.holidays (
  day date primary key,
  name text not null check (length(btrim(name)) between 1 and 80)
);
alter table public.holidays enable row level security;
drop policy if exists "team holidays read" on public.holidays;
drop policy if exists "hr holidays" on public.holidays;
create policy "team holidays read" on public.holidays for select using (public.is_team());
create policy "hr holidays" on public.holidays for all using (public.is_hr()) with check (public.is_hr());

grant select, insert, update, delete on public.staff_attendance, public.leave_requests, public.holidays to authenticated;

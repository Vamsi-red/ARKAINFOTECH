-- Personal settings: each person chooses which emails they get. Bells always arrive; these only stop the email copy.
-- email_alerts: emails for alerts (approvals, tasks, requests…) · daily_email: the morning summary emails · class_reminders: "class today" emails.
-- Account emails (welcome, receipts, payslips, fee reminders) always go. Offers and news use the existing email_optouts list.
alter table public.profiles add column if not exists email_alerts boolean not null default true;
alter table public.profiles add column if not exists daily_email boolean not null default true;
alter table public.profiles add column if not exists class_reminders boolean not null default true;

-- Only the person (or an admin) changes their own email choices; HR can edit employee details but not these.
create or replace function public.guard_profile_role()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
    if (select auth.uid()) <> old.id and (new.full_name is distinct from old.full_name or new.phone is distinct from old.phone or new.on_leave is distinct from old.on_leave
      or new.email_alerts is distinct from old.email_alerts or new.daily_email is distinct from old.daily_email or new.class_reminders is distinct from old.class_reminders) then
      raise exception 'Only admins can change someone else''s profile';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $function$;

-- Admin → Rules can switch off "New enrolment → Academics head" (admin_settings key 'automation', enrolment.on = false).
create or replace function public.tell_academics_enrolment() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  who text;
  course text;
  batch text;
  head uuid;
begin
  if new.status <> 'active' then return null; end if;
  if exists (select 1 from public.admin_settings where key = 'automation' and value #>> '{enrolment,on}' = 'false') then return null; end if;
  select coalesce(nullif(full_name, ''), email, 'A student') into who from public.profiles where id = new.student_id;
  select title into course from public.courses where id = new.course_id;
  select name into batch from public.batches where id = new.batch_id;
  select d.head_id into head from public.departments d join public.profiles h on h.id = d.head_id
    where d.name = 'Academics' and h.role::text <> 'student' and not h.is_demo limit 1;
  insert into public.notifications (user_id, title, body, url, key)
  select p.id, left('New student: ' || who || ' in ' || coalesce(course, 'a course'), 300),
    case when batch is null then 'No batch yet: put them in one.' else 'In the batch ' || batch || '.' end,
    case p.role::text when 'admin' then '/admin/students/' || new.student_id when 'trainer' then '/trainer' end,
    'enrolment:' || new.id || ':' || p.id
  from public.profiles p
  where not p.is_demo and (p.id = head or (head is null and p.role::text = 'admin'))
  on conflict (key) do nothing;
  return null;
end $$;

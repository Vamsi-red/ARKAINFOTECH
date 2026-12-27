-- Batch change requests, student numbers for the student ID card, Zoom meetings on classes,
-- a company assets register, new joiner checklists and policies people confirm they've read.

-- A. Students ask to move to another batch of their course (or to be put in one); an admin approves or declines.
create table if not exists public.batch_requests (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  from_batch uuid references public.batches on delete set null,
  to_batch uuid not null references public.batches on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 2 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  note text check (char_length(note) <= 500),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists batch_requests_one_open on public.batch_requests (enrolment_id) where status = 'pending';
create index if not exists batch_requests_student_id_idx on public.batch_requests (student_id);
create index if not exists batch_requests_from_batch_idx on public.batch_requests (from_batch);
create index if not exists batch_requests_to_batch_idx on public.batch_requests (to_batch);
create index if not exists batch_requests_decided_by_idx on public.batch_requests (decided_by);
alter table public.batch_requests enable row level security;
drop policy if exists "batch requests read" on public.batch_requests;
create policy "batch requests read" on public.batch_requests for select to authenticated using (student_id = (select auth.uid()) or public.is_admin());
revoke insert, update, delete on public.batch_requests from anon, authenticated;
grant select on public.batch_requests to authenticated;

-- B. A student number on every account (ARKS00001…), shown on the student ID card. New accounts get the next one;
--    only admins can change it.
create sequence if not exists public.student_code_seq;
alter table public.profiles add column if not exists student_code text unique check (student_code is null or student_code ~ '^ARKS[0-9]{5,}$');
with s as (select id, row_number() over (order by created_at, id) n from public.profiles where role::text = 'student' and student_code is null)
update public.profiles p set student_code = 'ARKS' || lpad((coalesce((select max(substring(student_code from 5)::int) from public.profiles where student_code is not null), 0) + s.n)::text, 5, '0')
from s where p.id = s.id;
select setval('public.student_code_seq', coalesce((select max(substring(student_code from 5)::int) from public.profiles where student_code is not null), 0) + 1, false);
create or replace function public.next_student_code() returns text language sql volatile set search_path = '' as $$
  select 'ARKS' || lpad(n::text, greatest(5, length(n::text)), '0') from (select nextval('public.student_code_seq') n) s;
$$;
revoke execute on function public.next_student_code() from public, anon, authenticated;
alter table public.profiles alter column student_code set default public.next_student_code();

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
    if new.student_code is distinct from old.student_code then new.student_code = old.student_code; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $function$;

-- C. A class can carry the Zoom meeting made for it: the trainer starts it as host, and it goes when the class does.
alter table public.class_sessions add column if not exists zoom_id text check (zoom_id is null or zoom_id ~ '^[0-9]{6,15}$');
-- Only the server sets it (a trainer could otherwise point their class at another class's meeting and get its host link).
create or replace function public.guard_class_zoom() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then new.zoom_id = null;
    elsif new.zoom_id is distinct from old.zoom_id then new.zoom_id = old.zoom_id; end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_class_zoom() from public, anon, authenticated;
drop trigger if exists class_sessions_zoom_guard on public.class_sessions;
create trigger class_sessions_zoom_guard before insert or update on public.class_sessions for each row execute function public.guard_class_zoom();

-- D. Company assets (laptops, phones, SIMs, ID cards…): what there is and who has it. HR and admins manage the list;
--    people see what they hold. Every change goes into the history.
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('laptop', 'phone', 'sim', 'id_card', 'other')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  serial text check (char_length(serial) <= 80),
  holder_id uuid references public.profiles on delete set null,
  issued_on date,
  note text check (char_length(note) <= 500),
  recorded_by uuid references public.profiles on delete set null, -- who last changed it (the history names them)
  created_at timestamptz not null default now()
);
create index if not exists assets_holder_id_idx on public.assets (holder_id);
create index if not exists assets_recorded_by_idx on public.assets (recorded_by);
alter table public.assets enable row level security;
drop policy if exists "assets read" on public.assets;
create policy "assets read" on public.assets for select to authenticated using (public.is_hr() or public.is_admin() or holder_id = (select auth.uid()));
revoke insert, update, delete on public.assets from anon, authenticated;
grant select on public.assets to authenticated;
drop trigger if exists assets_history on public.assets;
create trigger assets_history after insert or update or delete on public.assets for each row execute function public.log_change();

-- E. A checklist for each new joiner (documents, bank details, laptop, accounts…); HR ticks the steps.
create table if not exists public.onboarding_steps (
  user_id uuid not null references public.profiles on delete cascade,
  step text not null check (step ~ '^[a-z_]{2,30}$'),
  done_by uuid references public.profiles on delete set null,
  done_at timestamptz not null default now(),
  primary key (user_id, step)
);
create index if not exists onboarding_steps_done_by_idx on public.onboarding_steps (done_by);
alter table public.onboarding_steps enable row level security;
drop policy if exists "onboarding read" on public.onboarding_steps;
create policy "onboarding read" on public.onboarding_steps for select to authenticated using (public.is_hr() or public.is_admin() or user_id = (select auth.uid()));
revoke insert, update, delete on public.onboarding_steps from anon, authenticated;
grant select on public.onboarding_steps to authenticated;

-- F. Policies people must confirm they've read: who confirmed, and when.
alter table public.documents add column if not exists needs_ack boolean not null default false;
create table if not exists public.document_acks (
  document_id uuid not null references public.documents on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  acked_at timestamptz not null default now(),
  primary key (document_id, user_id)
);
create index if not exists document_acks_user_id_idx on public.document_acks (user_id);
alter table public.document_acks enable row level security;
drop policy if exists "document acks read" on public.document_acks;
create policy "document acks read" on public.document_acks for select to authenticated using (user_id = (select auth.uid()) or public.is_hr() or public.is_admin() or public.is_ops());
revoke insert, update, delete on public.document_acks from anon, authenticated;
grant select on public.document_acks to authenticated;

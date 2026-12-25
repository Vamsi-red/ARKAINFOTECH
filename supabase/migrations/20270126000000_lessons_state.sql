-- Lessons a student has watched: a course video (its course_resources id) or a class recording ('s-' + class session id).
-- Students tick their own; their trainers and admins can read them.
create table if not exists public.lessons_watched (
  student_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson text not null check (lesson ~ '^(s-)?[0-9a-f-]{36}$'),
  at timestamptz not null default now(),
  primary key (student_id, lesson)
);
create index if not exists lessons_watched_course on public.lessons_watched (course_id, student_id);
alter table public.lessons_watched enable row level security;
drop policy if exists "lessons watched read" on public.lessons_watched;
create policy "lessons watched read" on public.lessons_watched for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.enrolments e where e.student_id = lessons_watched.student_id and e.course_id = lessons_watched.course_id and public.trains_batch(e.batch_id)));
drop policy if exists "lessons watched own add" on public.lessons_watched;
create policy "lessons watched own add" on public.lessons_watched for insert to authenticated with check (student_id = (select auth.uid()));
drop policy if exists "lessons watched own remove" on public.lessons_watched;
create policy "lessons watched own remove" on public.lessons_watched for delete to authenticated using (student_id = (select auth.uid()));

-- A student's state (GST state code, e.g. 36 Telangana), for the place of supply on their tax invoice.
alter table public.profiles add column if not exists state_code text;
alter table public.profiles drop constraint if exists profiles_state_code_check;
alter table public.profiles add constraint profiles_state_code_check check (state_code is null or state_code ~ '^[0-9]{2}$');

-- Each payment keeps the student's state from when it was made, so an invoice never changes afterwards.
-- Empty = not known, which bills as our own state (CGST + SGST), as before.
alter table public.payments add column if not exists supply_state text;
alter table public.payments drop constraint if exists payments_supply_state_check;
alter table public.payments add constraint payments_supply_state_check check (supply_state is null or supply_state ~ '^[0-9]{2}$');
create or replace function public.payment_supply_state() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.supply_state is null then
    select p.state_code into new.supply_state from public.profiles p where p.id = new.student_id;
  end if;
  return new;
end $$;
drop trigger if exists payments_supply_state on public.payments;
create trigger payments_supply_state before insert on public.payments for each row execute function public.payment_supply_state();

-- Sprint 6: trainer role, class sessions, attendance, batch materials, assignments, completion.
alter type public.app_role add value if not exists 'trainer';

create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer') and not is_demo);
$$;
drop policy "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer'));

alter table public.batches add column trainer_id uuid references public.profiles on delete set null, add column ends_on date;
create index batches_trainer_idx on public.batches (trainer_id);

-- who teaches / attends a batch (security definer: used inside policies)
create or replace function public.trains_batch(b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.batches where id = b and trainer_id = (select auth.uid()));
$$;
create or replace function public.in_batch(b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where batch_id = b and student_id = (select auth.uid()) and status = 'active');
$$;
revoke execute on function public.trains_batch(uuid), public.in_batch(uuid) from public, anon;
grant execute on function public.trains_batch(uuid), public.in_batch(uuid) to authenticated;

-- trainers see the batches they teach (even unpublished), their students' enrolments and names
create policy "trainer batches read" on public.batches for select using (trainer_id = (select auth.uid()));
create policy "trainer enrolments read" on public.enrolments for select using (batch_id is not null and public.trains_batch(batch_id));
create policy "trainer students read" on public.profiles for select using (exists (
  select 1 from public.enrolments e join public.batches b on b.id = e.batch_id where e.student_id = profiles.id and b.trainer_id = (select auth.uid())));
create policy "trainer courses read" on public.courses for select using (exists (select 1 from public.batches b where b.course_id = courses.id and b.trainer_id = (select auth.uid())));

create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches on delete cascade,
  starts_at timestamptz not null,
  minutes int not null default 90 check (minutes between 15 and 480),
  title text not null default '' check (char_length(title) <= 160),
  meet_url text check (meet_url ~ '^https://'),
  recording_url text check (recording_url ~ '^https://'),
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now()
);
create index class_sessions_batch_idx on public.class_sessions (batch_id, starts_at);
alter table public.class_sessions enable row level security;
create policy "sessions read" on public.class_sessions for select using (public.is_content_reader() or public.trains_batch(batch_id) or public.in_batch(batch_id));
create policy "sessions write" on public.class_sessions for all using (public.is_editor() or public.trains_batch(batch_id)) with check (public.is_editor() or public.trains_batch(batch_id));

create table public.attendance (
  session_id uuid not null references public.class_sessions on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  present boolean not null,
  marked_by uuid references public.profiles on delete set null,
  marked_at timestamptz not null default now(),
  primary key (session_id, student_id)
);
alter table public.attendance enable row level security;
create policy "attendance read" on public.attendance for select using (
  student_id = (select auth.uid()) or public.is_admin() or exists (select 1 from public.class_sessions s where s.id = session_id and public.trains_batch(s.batch_id)));
create policy "attendance write" on public.attendance for all
  using (public.is_admin() or exists (select 1 from public.class_sessions s where s.id = session_id and public.trains_batch(s.batch_id)))
  with check (public.is_admin() or exists (select 1 from public.class_sessions s where s.id = session_id and public.trains_batch(s.batch_id)));

-- materials can belong to one batch (recordings, datasets) instead of the whole course
alter table public.course_resources add column batch_id uuid references public.batches on delete cascade;
drop policy "resources for enrolled or staff" on public.course_resources;
create policy "resources for enrolled or staff" on public.course_resources for select using (
  public.is_content_reader() or (batch_id is null and public.is_enrolled(course_id)) or (batch_id is not null and (public.in_batch(batch_id) or public.trains_batch(batch_id))));
create policy "resources trainer" on public.course_resources for all using (batch_id is not null and public.trains_batch(batch_id)) with check (batch_id is not null and public.trains_batch(batch_id));

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  due_on date,
  created_at timestamptz not null default now()
);
alter table public.assignments enable row level security;
create policy "assignments read" on public.assignments for select using (public.is_content_reader() or public.trains_batch(batch_id) or public.in_batch(batch_id));
create policy "assignments write" on public.assignments for all using (public.is_editor() or public.trains_batch(batch_id)) with check (public.is_editor() or public.trains_batch(batch_id));

-- submissions are written only by server actions (students submit, trainers review), so: read-only policies
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  url text not null check (url ~ '^https://' and char_length(url) <= 500),
  note text check (char_length(note) <= 1000),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'changes')),
  feedback text check (char_length(feedback) <= 2000),
  grade text check (char_length(grade) <= 20),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  unique (assignment_id, student_id)
);
alter table public.submissions enable row level security;
create policy "submissions read" on public.submissions for select using (
  student_id = (select auth.uid()) or public.is_admin() or exists (select 1 from public.assignments a where a.id = assignment_id and public.trains_batch(a.batch_id)));

grant select, insert, update, delete on public.class_sessions, public.attendance, public.assignments to authenticated;
grant select on public.submissions to authenticated;

do $$ declare t text; begin
  foreach t in array array['class_sessions','assignments','submissions'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_change()', t || '_history', t);
  end loop;
end $$;

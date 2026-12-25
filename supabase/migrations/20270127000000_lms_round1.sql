-- Student LMS, round 1: modules, resuming lessons and learning time, notes and bookmarks,
-- files on assignments with an "Under review" status, and tests with explanations and retakes.

-- Modules: a lesson belongs to a module (usually one of the course's syllabus modules). Lessons with none are listed as "Lessons".
alter table public.course_resources add column if not exists module text check (char_length(module) <= 120);

-- Where a student is in each lesson: the second to resume from, time spent on it, when they were last on it, and whether it's bookmarked.
-- Written only by the server (the lesson player reports every minute); read by the student, their trainer and admins.
create table if not exists public.lesson_progress (
  student_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete cascade,
  lesson text not null check (lesson ~ '^(s-)?[0-9a-f-]{36}$'),
  position int not null default 0 check (position between 0 and 86400),
  seconds int not null default 0 check (seconds >= 0),
  bookmarked boolean not null default false,
  at timestamptz not null default now(),
  primary key (student_id, lesson)
);
create index if not exists lesson_progress_recent on public.lesson_progress (student_id, at desc);
alter table public.lesson_progress enable row level security;
drop policy if exists "lesson progress read" on public.lesson_progress;
create policy "lesson progress read" on public.lesson_progress for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.enrolments e where e.student_id = lesson_progress.student_id and e.course_id = lesson_progress.course_id and public.trains_batch(e.batch_id)));
revoke insert, update, delete on public.lesson_progress from anon, authenticated;
grant select on public.lesson_progress to authenticated;

-- Time spent learning each day (India time): learning hours, weekly activity and streaks. Written only by the server.
create table if not exists public.learning_days (
  student_id uuid not null references public.profiles on delete cascade,
  day date not null,
  seconds int not null default 0 check (seconds between 0 and 86400),
  primary key (student_id, day)
);
alter table public.learning_days enable row level security;
drop policy if exists "learning days read" on public.learning_days;
create policy "learning days read" on public.learning_days for select to authenticated using (student_id = (select auth.uid()) or public.is_admin());
revoke insert, update, delete on public.learning_days from anon, authenticated;
grant select on public.learning_days to authenticated;

-- A student's own notes on a lesson, optionally at a second in the video. Private to them.
create table if not exists public.lesson_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete cascade,
  lesson text not null check (lesson ~ '^(s-)?[0-9a-f-]{36}$'),
  body text not null check (char_length(body) between 1 and 2000),
  at_second int check (at_second between 0 and 86400),
  created_at timestamptz not null default now()
);
create index if not exists lesson_notes_student on public.lesson_notes (student_id, course_id, created_at);
alter table public.lesson_notes enable row level security;
drop policy if exists "lesson notes own read" on public.lesson_notes;
create policy "lesson notes own read" on public.lesson_notes for select to authenticated using (student_id = (select auth.uid()));
drop policy if exists "lesson notes own add" on public.lesson_notes;
create policy "lesson notes own add" on public.lesson_notes for insert to authenticated with check (student_id = (select auth.uid()) and public.is_enrolled(course_id));
drop policy if exists "lesson notes own remove" on public.lesson_notes;
create policy "lesson notes own remove" on public.lesson_notes for delete to authenticated using (student_id = (select auth.uid()));
revoke update on public.lesson_notes from anon, authenticated;
grant select, insert, delete on public.lesson_notes to authenticated;

-- Assignments: a file or image as well as, or instead of, a link; and "Under review".
alter table public.submissions alter column url drop not null;
alter table public.submissions add column if not exists file_path text check (char_length(file_path) <= 300);
alter table public.submissions drop constraint if exists submissions_work;
alter table public.submissions add constraint submissions_work check (url is not null or file_path is not null);
alter table public.submissions drop constraint if exists submissions_status_check;
alter table public.submissions add constraint submissions_status_check check (status in ('submitted', 'reviewing', 'approved', 'changes'));

-- Their files, private: <student id>/<assignment id>/<file>. The student adds to their own folder for an assignment in their batch;
-- they, the batch's trainer and admins can open them.
insert into storage.buckets (id, name, public, file_size_limit) values ('submission-files', 'submission-files', false, 10485760)
on conflict (id) do nothing;
drop policy if exists "submission files add" on storage.objects;
create policy "submission files add" on storage.objects for insert to authenticated with check (
  bucket_id = 'submission-files' and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (select 1 from public.assignments a where a.id::text = (storage.foldername(name))[2] and public.in_batch(a.batch_id)));
drop policy if exists "submission files read" on storage.objects;
create policy "submission files read" on storage.objects for select to authenticated using (
  bucket_id = 'submission-files' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin()
    or exists (select 1 from public.assignments a where a.id::text = (storage.foldername(name))[2] and public.trains_batch(a.batch_id))));

-- Tests: an explanation for each answer, and up to 5 attempts. The best attempt stays in assessment_results (so every report
-- keeps working); the others are kept in assessment_attempts. retake_started_at is the clock of a retake in progress.
alter table public.assessment_questions add column if not exists explanation text check (char_length(explanation) <= 2000);
alter table public.assessments add column if not exists attempts int not null default 1 check (attempts between 1 and 5);
alter table public.assessment_results add column if not exists retake_started_at timestamptz;
create table if not exists public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  answers int[] not null default '{}',
  score numeric not null,
  max_score int not null,
  late boolean not null default false,
  started_at timestamptz,
  submitted_at timestamptz not null
);
create index if not exists assessment_attempts_student on public.assessment_attempts (assessment_id, student_id);
alter table public.assessment_attempts enable row level security;
drop policy if exists "assessment attempts read" on public.assessment_attempts;
create policy "assessment attempts read" on public.assessment_attempts for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.assessments a where a.id = assessment_id and public.trains_batch(a.batch_id)));
revoke insert, update, delete on public.assessment_attempts from anon, authenticated;
grant select on public.assessment_attempts to authenticated;

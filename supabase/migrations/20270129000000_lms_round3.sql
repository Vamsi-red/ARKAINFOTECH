-- Student LMS, round 3: key points on lessons, flashcards with a revision mode, a personal learning plan (target
-- finish date) with a calendar, and a skill check before and after a course.

-- Key points: a short summary of a lesson, shown under the video and in revision mode.
alter table public.course_resources add column if not exists summary text check (char_length(summary) <= 3000);

-- Flashcards for a course (optionally one module), written by content editors, admins and the course's trainers.
-- Students on the course (with access) read them; written only by the server.
create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  module text check (char_length(module) <= 120),
  front text not null check (char_length(btrim(front)) between 1 and 300),
  back text not null check (char_length(btrim(back)) between 1 and 1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists flashcards_course on public.flashcards (course_id, module, created_at);
alter table public.flashcards enable row level security;
drop policy if exists "flashcards read" on public.flashcards;
create policy "flashcards read" on public.flashcards for select to authenticated using (
  public.is_enrolled(course_id) or public.moderates_course(course_id) or public.is_content_reader());
revoke insert, update, delete on public.flashcards from anon, authenticated;
grant select on public.flashcards to authenticated;

-- Each student's place with each card (Leitner boxes 1-5: a card they know comes back after 1, 2, 4, 8, then 16 days).
create table if not exists public.flashcard_reviews (
  card_id uuid not null references public.flashcards on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  box int not null check (box between 1 and 5),
  due_on date not null,
  reviewed_at timestamptz not null default now(),
  primary key (card_id, student_id)
);
create index if not exists flashcard_reviews_student on public.flashcard_reviews (student_id, due_on);
alter table public.flashcard_reviews enable row level security;
drop policy if exists "flashcard reviews own" on public.flashcard_reviews;
create policy "flashcard reviews own" on public.flashcard_reviews for select to authenticated using (student_id = (select auth.uid()));
revoke insert, update, delete on public.flashcard_reviews from anon, authenticated;
grant select on public.flashcard_reviews to authenticated;

-- Learning plan: the date a student wants to finish a course by (set on My plan).
alter table public.enrolments add column if not exists target_on date;

-- Skill check: questions per course, each on one of the course's skills, taken before starting and again at the end.
-- Questions hold the answers, so only editors, admins and the course's trainers read them; students get them from the server.
create table if not exists public.skill_questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  skill text not null check (char_length(btrim(skill)) between 1 and 80),
  prompt text not null check (char_length(btrim(prompt)) between 3 and 500),
  options text[] not null check (cardinality(options) between 2 and 6),
  answer int not null check (answer >= 0 and answer < cardinality(options)),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists skill_questions_course on public.skill_questions (course_id, sort_order, created_at);
alter table public.skill_questions enable row level security;
drop policy if exists "skill questions read" on public.skill_questions;
create policy "skill questions read" on public.skill_questions for select to authenticated using (public.is_content_reader() or public.moderates_course(course_id));
revoke insert, update, delete on public.skill_questions from anon, authenticated;
grant select on public.skill_questions to authenticated;

-- A student's result: right and total per skill ({"Docker": [3, 4], ...}), once before and once after. Server only.
create table if not exists public.skill_checks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete cascade,
  kind text not null check (kind in ('before', 'after')),
  scores jsonb not null,
  right_count int not null check (right_count >= 0),
  total int not null check (total > 0 and right_count <= total),
  taken_at timestamptz not null default now(),
  unique (student_id, course_id, kind)
);
alter table public.skill_checks enable row level security;
drop policy if exists "skill checks read" on public.skill_checks;
create policy "skill checks read" on public.skill_checks for select to authenticated using (student_id = (select auth.uid()) or public.moderates_course(course_id));
revoke insert, update, delete on public.skill_checks from anon, authenticated;
grant select on public.skill_checks to authenticated;

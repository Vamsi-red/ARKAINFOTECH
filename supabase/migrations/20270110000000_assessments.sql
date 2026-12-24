-- Assessments: tests for a batch. Online tests are multiple choice, taken in the student portal and marked automatically;
-- offline exams get marks entered by the trainer. Drafts are hidden from students until published.
-- Students never read questions directly (the correct answers live there): the server shows them without answers.
-- Every write goes through a server action that checks who is asking.

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches on delete cascade,
  title text not null check (length(title) between 3 and 160),
  instructions text check (length(instructions) <= 4000),
  mode text not null default 'online' check (mode in ('online', 'offline')),
  max_marks int check (max_marks between 1 and 1000),            -- offline exams; online tests add up their questions
  pass_percent int not null default 40 check (pass_percent between 0 and 100),
  minutes int check (minutes between 1 and 300),                 -- online time limit, optional
  due_on date,                                                   -- online: last day to take it; offline: exam date
  published_at timestamptz,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (mode = 'online' or max_marks is not null)
);
create index if not exists assessments_batch_idx on public.assessments (batch_id, created_at);

create table if not exists public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments on delete cascade,
  sort_order int not null default 0,
  prompt text not null check (length(prompt) between 1 and 2000),
  options text[] not null check (array_length(options, 1) between 2 and 6),
  answer int not null check (answer >= 0 and answer < array_length(options, 1)),
  marks int not null default 1 check (marks between 1 and 20)
);
create index if not exists assessment_questions_idx on public.assessment_questions (assessment_id, sort_order);

-- One result per student per test: an online attempt (started, then submitted) or marks entered by the trainer.
create table if not exists public.assessment_results (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  started_at timestamptz,
  submitted_at timestamptz,
  answers int[],
  score numeric(6, 1) check (score >= 0),
  max_score int check (max_score > 0),
  late boolean not null default false,                           -- submitted after the time limit
  marked_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now(),
  unique (assessment_id, student_id),
  check (score is null or score <= max_score)
);
create index if not exists assessment_results_student_idx on public.assessment_results (student_id);

alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_results enable row level security;
drop policy if exists "assessments read" on public.assessments;
create policy "assessments read" on public.assessments for select using (
  public.is_content_reader() or public.trains_batch(batch_id) or (published_at is not null and public.in_batch(batch_id)));
drop policy if exists "assessment questions read" on public.assessment_questions;
create policy "assessment questions read" on public.assessment_questions for select using (
  public.is_content_reader() or exists (select 1 from public.assessments a where a.id = assessment_id and public.trains_batch(a.batch_id)));
drop policy if exists "assessment results read" on public.assessment_results;
create policy "assessment results read" on public.assessment_results for select using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.assessments a where a.id = assessment_id and public.trains_batch(a.batch_id)));
grant select on public.assessments, public.assessment_questions, public.assessment_results to authenticated;

drop trigger if exists assessments_history on public.assessments;
create trigger assessments_history after insert or update or delete on public.assessments for each row execute function public.log_change();
drop trigger if exists assessment_results_history on public.assessment_results;
create trigger assessment_results_history after insert or update or delete on public.assessment_results for each row execute function public.log_change();

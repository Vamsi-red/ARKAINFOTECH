-- HR, part 2: breaks, requests to HR, staff announcements, hiring and performance reviews.

-- Breaks: the start of the break in progress and the minutes taken so far today. Working hours leave them out.
alter table public.staff_attendance
  add column if not exists break_start timestamptz,
  add column if not exists break_minutes integer not null default 0 check (break_minutes between 0 and 1440);

-- Requests to HR from any team member: fix a day's attendance, a letter, an ID card, an asset or anything else.
-- HR approves a correction (which fixes the day) or marks other requests done, or turns them down with a note.
-- Written by server actions with the service key after checks; recorded_by names who did it in the history.
create table if not exists public.hr_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('correction', 'letter', 'id_card', 'asset', 'other')),
  day date,
  check_in time,
  check_out time,
  details text not null check (char_length(details) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'done', 'rejected')),
  note text check (char_length(note) <= 300),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (kind <> 'correction' or (day is not null and (check_in is not null or check_out is not null))),
  check (check_out is null or check_in is null or check_out >= check_in)
);
create index if not exists hr_requests_open_idx on public.hr_requests (status, created_at);
create index if not exists hr_requests_user_idx on public.hr_requests (user_id, created_at desc);
alter table public.hr_requests enable row level security;
drop policy if exists "hr requests read" on public.hr_requests;
create policy "hr requests read" on public.hr_requests for select using (user_id = (select auth.uid()) or public.is_hr());
drop trigger if exists hr_requests_history on public.hr_requests;
create trigger hr_requests_history after insert or update or delete on public.hr_requests for each row execute function public.log_change();

-- Announcements from HR to the whole team: the students' announcements table gets a 'staff' audience. Students never see those
-- (its read policy shows team members everything and students only their own audiences); HR writes them.
alter table public.announcements drop constraint if exists announcements_audience_check;
alter table public.announcements add constraint announcements_audience_check check (audience in ('students', 'course', 'batch', 'staff'));
drop policy if exists "hr staff announcements" on public.announcements;
create policy "hr staff announcements" on public.announcements for all using (public.is_hr() and audience = 'staff') with check (public.is_hr() and audience = 'staff');

-- Hiring: candidates for a role, their interviews and the offer. HR runs it; interviewers see the candidates they interview
-- and give feedback (through a server action). Resumes and offer letters live under hiring/ in the private staff-files bucket.
create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 1 and 80),
  phone text check (char_length(phone) <= 20),
  email text check (char_length(email) <= 120),
  role text not null check (char_length(role) between 1 and 80),
  source text not null default 'other' check (source in ('website', 'referral', 'linkedin', 'job_portal', 'walk_in', 'other')),
  stage text not null default 'applied' check (stage in ('applied', 'screening', 'interview', 'selected', 'offered', 'joined', 'rejected', 'withdrawn')),
  resume_path text check (resume_path ~ '^hiring/[^/]+$'),
  note text check (char_length(note) <= 1000),
  offer_ctc numeric(12, 2) check (offer_ctc >= 0),
  offer_letter_path text check (offer_letter_path ~ '^hiring/[^/]+$'),
  joining_on date,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists candidates_stage_idx on public.candidates (stage, created_at desc);

create table if not exists public.interviews (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates on delete cascade,
  round text not null check (char_length(round) between 1 and 60),
  at timestamptz not null,
  mode text not null default 'in_person' check (mode in ('in_person', 'phone', 'video')),
  interviewer_id uuid references public.profiles on delete set null,
  result text not null default 'pending' check (result in ('pending', 'pass', 'hold', 'fail')),
  rating smallint check (rating between 1 and 5),
  feedback text check (char_length(feedback) <= 1000),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists interviews_candidate_idx on public.interviews (candidate_id, at);
create index if not exists interviews_interviewer_idx on public.interviews (interviewer_id, at);

alter table public.candidates enable row level security;
alter table public.interviews enable row level security;
drop policy if exists "candidates read" on public.candidates;
create policy "candidates read" on public.candidates for select using (public.is_hr()
  or exists (select 1 from public.interviews i where i.candidate_id = candidates.id and i.interviewer_id = (select auth.uid())));
drop policy if exists "hr candidates" on public.candidates;
create policy "hr candidates" on public.candidates for all using (public.is_hr()) with check (public.is_hr());
drop policy if exists "interviews read" on public.interviews;
create policy "interviews read" on public.interviews for select using (public.is_hr() or interviewer_id = (select auth.uid()));
drop policy if exists "hr interviews" on public.interviews;
create policy "hr interviews" on public.interviews for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists candidates_history on public.candidates;
create trigger candidates_history after insert or update or delete on public.candidates for each row execute function public.log_change();
drop trigger if exists interviews_history on public.interviews;
create trigger interviews_history after insert or update or delete on public.interviews for each row execute function public.log_change();

drop policy if exists "hiring files read" on storage.objects;
create policy "hiring files read" on storage.objects for select using (bucket_id = 'staff-files' and (storage.foldername(name))[1] = 'hiring' and public.is_hr());
drop policy if exists "hiring files add" on storage.objects;
create policy "hiring files add" on storage.objects for insert with check (bucket_id = 'staff-files' and (storage.foldername(name))[1] = 'hiring' and public.is_hr());

-- HR posts the jobs on the website's Careers page (the jobs and careers sections of website content only).
drop policy if exists "hr job postings" on public.site_content;
create policy "hr job postings" on public.site_content for all using (public.is_hr() and key in ('jobs', 'careers')) with check (public.is_hr() and key in ('jobs', 'careers'));

-- Performance reviews: HR starts one for a period with the goals (KPIs) to judge it by; the employee writes a self-assessment,
-- then their reporting manager (or HR, for people who report to Admin) rates them and writes feedback.
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  period text not null check (char_length(period) between 1 and 60),
  due_on date not null,
  goals text check (char_length(goals) <= 2000),
  reviewer_id uuid references public.profiles on delete set null,
  status text not null default 'self' check (status in ('self', 'manager', 'done')),
  self_rating smallint check (self_rating between 1 and 5),
  self_note text check (char_length(self_note) <= 2000),
  self_at timestamptz,
  manager_rating smallint check (manager_rating between 1 and 5),
  manager_note text check (char_length(manager_note) <= 2000),
  manager_at timestamptz,
  manager_by uuid references public.profiles on delete set null,
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, period)
);
create index if not exists reviews_status_idx on public.reviews (status, due_on);
alter table public.reviews enable row level security;
drop policy if exists "reviews read" on public.reviews;
create policy "reviews read" on public.reviews for select using (user_id = (select auth.uid()) or reviewer_id = (select auth.uid()) or public.is_hr());
drop policy if exists "hr reviews" on public.reviews;
create policy "hr reviews" on public.reviews for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists reviews_history on public.reviews;
create trigger reviews_history after insert or update or delete on public.reviews for each row execute function public.log_change();

-- Improvement plans: what has to get better, by when, and how it ended. HR writes them; the employee sees their own.
create table if not exists public.improvement_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  reason text not null check (char_length(reason) between 1 and 1000),
  goals text not null check (char_length(goals) between 1 and 2000),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  status text not null default 'open' check (status in ('open', 'passed', 'extended', 'closed')),
  outcome text check (char_length(outcome) <= 1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.improvement_plans enable row level security;
drop policy if exists "plans read" on public.improvement_plans;
create policy "plans read" on public.improvement_plans for select using (user_id = (select auth.uid()) or public.is_hr());
drop policy if exists "hr plans" on public.improvement_plans;
create policy "hr plans" on public.improvement_plans for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists improvement_plans_history on public.improvement_plans;
create trigger improvement_plans_history after insert or update or delete on public.improvement_plans for each row execute function public.log_change();

-- Recognition: a shout-out from HR ("Star performer, December"). The whole team can see them.
create table if not exists public.recognitions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  note text check (char_length(note) <= 300),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.recognitions enable row level security;
drop policy if exists "team recognitions read" on public.recognitions;
create policy "team recognitions read" on public.recognitions for select using (public.is_team());
drop policy if exists "hr recognitions" on public.recognitions;
create policy "hr recognitions" on public.recognitions for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists recognitions_history on public.recognitions;
create trigger recognitions_history after insert or update or delete on public.recognitions for each row execute function public.log_change();

-- Student LMS, round 2: doubts on a lesson (with a screenshot), course discussions, materials per class, module quizzes
-- and a batch leaderboard, career prep (resources, coding challenges, mock interviews), refund requests from students,
-- course validity with paid renewal, and phone/desktop alerts.

-- Doubts: a question to the trainer about a lesson (at a second in the video), with an optional screenshot on any message.
alter table public.tickets add column if not exists course_id uuid references public.courses on delete set null;
alter table public.tickets add column if not exists lesson text check (lesson ~ '^(s-)?[0-9a-f-]{36}$');
alter table public.tickets add column if not exists at_second int check (at_second between 0 and 86400);
alter table public.ticket_messages add column if not exists file_path text check (char_length(file_path) <= 300);
-- Screenshots and files on support messages, private: <uploader id>/<file>. Anyone signed in adds to their own folder;
-- the app opens them with the service key after checking the person may see the ticket.
insert into storage.buckets (id, name, public, file_size_limit) values ('ticket-files', 'ticket-files', false, 10485760)
on conflict (id) do nothing;
drop policy if exists "ticket files add" on storage.objects;
create policy "ticket files add" on storage.objects for insert to authenticated with check (
  bucket_id = 'ticket-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Course discussions: Q&A, introductions and project showcase, per course. Students enrolled in the course, its trainers
-- and admins read and post; authors remove their own; trainers and admins remove anything.
create or replace function public.moderates_course(c uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
    or exists (select 1 from public.course_trainers ct where ct.course_id = c and ct.trainer_id = (select auth.uid()))
    or exists (select 1 from public.batches b where b.course_id = c and b.trainer_id = (select auth.uid()));
$$;
revoke execute on function public.moderates_course(uuid) from public, anon;
grant execute on function public.moderates_course(uuid) to authenticated;
create table if not exists public.discussion_posts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  kind text not null check (kind in ('qa', 'intro', 'project')),
  title text not null check (char_length(btrim(title)) between 3 and 150),
  body text not null check (char_length(body) between 1 and 4000),
  url text check (url ~ '^https://' and char_length(url) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists discussion_posts_course on public.discussion_posts (course_id, kind, created_at desc);
create table if not exists public.discussion_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.discussion_posts on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists discussion_replies_post on public.discussion_replies (post_id, created_at);
alter table public.discussion_posts enable row level security;
alter table public.discussion_replies enable row level security;
drop policy if exists "discussion posts read" on public.discussion_posts;
create policy "discussion posts read" on public.discussion_posts for select to authenticated using (public.is_enrolled(course_id) or public.moderates_course(course_id));
drop policy if exists "discussion posts add" on public.discussion_posts;
create policy "discussion posts add" on public.discussion_posts for insert to authenticated with check (
  author_id = (select auth.uid()) and (public.is_enrolled(course_id) or public.moderates_course(course_id)));
drop policy if exists "discussion posts remove" on public.discussion_posts;
create policy "discussion posts remove" on public.discussion_posts for delete to authenticated using (author_id = (select auth.uid()) or public.moderates_course(course_id));
drop policy if exists "discussion replies read" on public.discussion_replies;
create policy "discussion replies read" on public.discussion_replies for select to authenticated using (
  exists (select 1 from public.discussion_posts p where p.id = post_id and (public.is_enrolled(p.course_id) or public.moderates_course(p.course_id))));
drop policy if exists "discussion replies add" on public.discussion_replies;
create policy "discussion replies add" on public.discussion_replies for insert to authenticated with check (author_id = (select auth.uid())
  and exists (select 1 from public.discussion_posts p where p.id = post_id and (public.is_enrolled(p.course_id) or public.moderates_course(p.course_id))));
drop policy if exists "discussion replies remove" on public.discussion_replies;
create policy "discussion replies remove" on public.discussion_replies for delete to authenticated using (author_id = (select auth.uid())
  or exists (select 1 from public.discussion_posts p where p.id = post_id and public.moderates_course(p.course_id)));
revoke update on public.discussion_posts, public.discussion_replies from anon, authenticated;
grant select, insert, delete on public.discussion_posts, public.discussion_replies to authenticated;

-- Materials for one class (slides, code, a dataset): shown with that class on the Live classes page.
alter table public.course_resources add column if not exists session_id uuid references public.class_sessions on delete set null;

-- Module quizzes: a test can belong to a module of the course. Leaderboard: a student can keep themselves off it.
alter table public.assessments add column if not exists module text check (char_length(module) <= 120);
alter table public.profiles add column if not exists hide_leaderboard boolean not null default false;

-- Career prep, added by the Placements team: resume and interview resources and coding challenges, for all students
-- or one course. Students with a course see them; they mark challenges solved (with a link to their solution).
create table if not exists public.career_resources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('resume', 'interview', 'challenge')),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  url text check (url ~ '^https://' and char_length(url) <= 500),
  body text check (char_length(body) <= 4000),
  course_id uuid references public.courses on delete cascade,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (url is not null or body is not null)
);
create index if not exists career_resources_kind on public.career_resources (kind, created_at desc);
alter table public.career_resources enable row level security;
drop policy if exists "career resources read" on public.career_resources;
create policy "career resources read" on public.career_resources for select to authenticated using (
  public.is_team() or (course_id is null and exists (select 1 from public.enrolments e where e.student_id = (select auth.uid()) and e.status = 'active'))
  or public.is_enrolled(course_id));
revoke insert, update, delete on public.career_resources from anon, authenticated;
grant select on public.career_resources to authenticated;
create table if not exists public.challenge_solves (
  resource_id uuid not null references public.career_resources on delete cascade,
  student_id uuid not null default auth.uid() references public.profiles on delete cascade,
  url text check (url ~ '^https://' and char_length(url) <= 500),
  at timestamptz not null default now(),
  primary key (resource_id, student_id)
);
alter table public.challenge_solves enable row level security;
drop policy if exists "challenge solves read" on public.challenge_solves;
create policy "challenge solves read" on public.challenge_solves for select to authenticated using (student_id = (select auth.uid()) or public.is_placement());
drop policy if exists "challenge solves add" on public.challenge_solves;
create policy "challenge solves add" on public.challenge_solves for insert to authenticated with check (student_id = (select auth.uid())
  and exists (select 1 from public.career_resources r where r.id = resource_id and r.kind = 'challenge'));
drop policy if exists "challenge solves remove" on public.challenge_solves;
create policy "challenge solves remove" on public.challenge_solves for delete to authenticated using (student_id = (select auth.uid()));
revoke update on public.challenge_solves from anon, authenticated;
grant select, insert, delete on public.challenge_solves to authenticated;

-- Mock interviews: a student asks (topic, times that suit them), the Placements team schedules one (time, link or room,
-- interviewer) and records feedback and a rating after. Written only by the server.
create table if not exists public.mock_interviews (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  topic text not null check (char_length(btrim(topic)) between 3 and 200),
  note text check (char_length(note) <= 1000),
  status text not null default 'requested' check (status in ('requested', 'scheduled', 'done', 'cancelled')),
  at timestamptz,
  place text check (char_length(place) <= 500),
  interviewer_id uuid references public.profiles on delete set null,
  feedback text check (char_length(feedback) <= 4000),
  rating int check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'scheduled' or at is not null)
);
create index if not exists mock_interviews_student on public.mock_interviews (student_id, created_at desc);
create index if not exists mock_interviews_open on public.mock_interviews (status, at) where status in ('requested', 'scheduled');
alter table public.mock_interviews enable row level security;
drop policy if exists "mock interviews read" on public.mock_interviews;
create policy "mock interviews read" on public.mock_interviews for select to authenticated using (
  student_id = (select auth.uid()) or interviewer_id = (select auth.uid()) or public.is_placement());
revoke insert, update, delete on public.mock_interviews from anon, authenticated;
grant select on public.mock_interviews to authenticated;
drop trigger if exists mock_interviews_history on public.mock_interviews;
create trigger mock_interviews_history after insert or update or delete on public.mock_interviews for each row execute function public.log_change();

-- Refunds: a student can ask for one on their payment (requested). Accounts accepts it (it becomes a refund to pay
-- out, as before) or declines it with a reason. Students read the refunds on their own payments.
alter table public.refunds drop constraint if exists refunds_status_check;
alter table public.refunds add constraint refunds_status_check check (status in ('requested', 'pending', 'paid', 'cancelled', 'declined'));
alter table public.refunds add column if not exists decline_reason text check (char_length(decline_reason) <= 500);
create unique index if not exists refunds_one_request on public.refunds (payment_id) where status = 'requested';
drop policy if exists "refunds own read" on public.refunds;
create policy "refunds own read" on public.refunds for select to authenticated using (
  exists (select 1 from public.payments p where p.id = payment_id and p.student_id = (select auth.uid())));

-- Course validity: months of access per course (blank = lifetime) and a renewal fee (rupees, before GST, like fee).
-- A new enrolment gets access until today + the months; existing enrolments keep lifetime access. When access ends,
-- lessons, classes, materials, tests and discussions lock until the student renews (a paid renewal adds the months
-- from today, or from the end date if it hasn't passed). Admins can also set the end date by hand.
alter table public.courses add column if not exists validity_months int check (validity_months between 1 and 60);
alter table public.courses add column if not exists renewal_fee int check (renewal_fee > 0);
alter table public.enrolments add column if not exists access_until date;
alter table public.payments add column if not exists renewal boolean not null default false;
create or replace function public.enrolment_access() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.access_until is null then
    select ((now() at time zone 'Asia/Kolkata')::date + make_interval(months => c.validity_months))::date into new.access_until
    from public.courses c where c.id = new.course_id and c.validity_months is not null;
  end if;
  return new;
end $$;
drop trigger if exists enrolments_access on public.enrolments;
create trigger enrolments_access before insert on public.enrolments for each row execute function public.enrolment_access();
create or replace function public.renew_access(p_enrolment uuid) returns date language sql security definer set search_path = '' as $$
  update public.enrolments e
  set access_until = (greatest(coalesce(e.access_until, (now() at time zone 'Asia/Kolkata')::date), (now() at time zone 'Asia/Kolkata')::date)
    + make_interval(months => c.validity_months))::date
  from public.courses c where e.id = p_enrolment and c.id = e.course_id and c.validity_months is not null
  returning e.access_until;
$$;
revoke execute on function public.renew_access(uuid) from public, anon, authenticated;
grant execute on function public.renew_access(uuid) to service_role;
create or replace function public.is_enrolled(c uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where course_id = c and student_id = (select auth.uid()) and status = 'active'
    and (access_until is null or access_until >= (now() at time zone 'Asia/Kolkata')::date));
$$;
create or replace function public.in_batch(b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where batch_id = b and student_id = (select auth.uid()) and status = 'active'
    and (access_until is null or access_until >= (now() at time zone 'Asia/Kolkata')::date));
$$;
drop policy if exists "course files read" on storage.objects;
create policy "course files read" on storage.objects for select using (
  bucket_id = 'course-files' and (public.is_content_reader() or (storage.foldername(name))[1] in (
    select course_id::text from public.enrolments where student_id = (select auth.uid()) and status = 'active'
      and (access_until is null or access_until >= (now() at time zone 'Asia/Kolkata')::date))));

-- Phone and desktop alerts (web push): one row per browser that turned them on. Server only.
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

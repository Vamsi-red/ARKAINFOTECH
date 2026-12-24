-- Student portal: personal and education details on the profile, announcements to students (all, a course or a batch),
-- support tickets with a reply thread, and student documents in a private "student-files" bucket.
-- Reads go through RLS; every write goes through a server action that checks who is asking.

-- 1) More about each person. Students fill these in on their profile; admins see them on the student's page.
alter table public.profiles
  add column if not exists date_of_birth date check (date_of_birth is null or date_of_birth > '1940-01-01'),
  add column if not exists city text check (city is null or length(city) <= 80),
  add column if not exists address text check (address is null or length(address) <= 300),
  add column if not exists qualification text check (qualification is null or length(qualification) <= 80),
  add column if not exists specialization text check (specialization is null or length(specialization) <= 80),
  add column if not exists college text check (college is null or length(college) <= 150),
  add column if not exists graduation_year int check (graduation_year is null or graduation_year between 1970 and 2040),
  add column if not exists linkedin_url text check (linkedin_url is null or (length(linkedin_url) <= 200 and linkedin_url ~ '^https://([a-z]{2,3}\.)?linkedin\.com/'));

-- 2) Announcements: shown on the student dashboard until their end date.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 3 and 150),
  body text not null check (length(body) between 1 and 4000),
  audience text not null default 'students' check (audience in ('students', 'course', 'batch')),
  course_id uuid references public.courses on delete cascade,
  batch_id uuid references public.batches on delete cascade,
  until date,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check ((audience = 'course') = (course_id is not null) and (audience = 'batch') = (batch_id is not null))
);
create index if not exists announcements_created_idx on public.announcements (created_at desc);
alter table public.announcements enable row level security;
drop policy if exists "announcements read" on public.announcements;
create policy "announcements read" on public.announcements for select to authenticated using (
  public.is_team() or audience = 'students'
  or (audience = 'course' and exists (select 1 from public.enrolments e where e.student_id = (select auth.uid()) and e.course_id = announcements.course_id and e.status = 'active'))
  or (audience = 'batch' and exists (select 1 from public.enrolments e where e.student_id = (select auth.uid()) and e.batch_id = announcements.batch_id and e.status = 'active')));
drop trigger if exists announcements_history on public.announcements;
create trigger announcements_history after insert or update or delete on public.announcements for each row execute function public.log_change();

-- 3) Support tickets: a student asks, admins reply, either side can close; a reply reopens a closed ticket.
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  subject text not null check (length(subject) between 3 and 150),
  category text not null default 'other' check (category in ('course', 'payment', 'technical', 'certificate', 'other')),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tickets_student_idx on public.tickets (student_id, updated_at desc);
create index if not exists tickets_status_idx on public.tickets (status, updated_at desc);
create table if not exists public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets on delete cascade,
  author_id uuid references public.profiles on delete set null,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
drop policy if exists "tickets read" on public.tickets;
create policy "tickets read" on public.tickets for select using (student_id = (select auth.uid()) or public.is_admin());
drop policy if exists "ticket messages read" on public.ticket_messages;
create policy "ticket messages read" on public.ticket_messages for select using (
  exists (select 1 from public.tickets t where t.id = ticket_messages.ticket_id and (t.student_id = (select auth.uid()) or public.is_admin())));
drop trigger if exists tickets_history on public.tickets;
create trigger tickets_history after insert or update or delete on public.tickets for each row execute function public.log_change();

-- 4) Student documents: files under students/<their id>/ in a private bucket; admins can mark them verified.
create table if not exists public.student_documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('id_proof', 'photo', 'marksheet', 'degree', 'resume', 'other')),
  file_path text not null unique check (file_path ~ '^students/[0-9a-f-]{36}/[^/]+$'),
  verified_at timestamptz,
  verified_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (split_part(file_path, '/', 2) = student_id::text)
);
create index if not exists student_documents_student_idx on public.student_documents (student_id, created_at desc);
alter table public.student_documents enable row level security;
drop policy if exists "student documents read" on public.student_documents;
create policy "student documents read" on public.student_documents for select using (student_id = (select auth.uid()) or public.is_admin());
drop trigger if exists student_documents_history on public.student_documents;
create trigger student_documents_history after insert or update or delete on public.student_documents for each row execute function public.log_change();

insert into storage.buckets (id, name, public, file_size_limit) values ('student-files', 'student-files', false, 10485760)
on conflict (id) do nothing;
drop policy if exists "student files read" on storage.objects;
create policy "student files read" on storage.objects for select using (
  bucket_id = 'student-files' and (storage.foldername(name))[1] = 'students'
  and ((storage.foldername(name))[2] = (select auth.uid())::text or public.is_admin()));
drop policy if exists "student files add" on storage.objects;
create policy "student files add" on storage.objects for insert with check (
  bucket_id = 'student-files' and (storage.foldername(name))[1] = 'students' and (storage.foldername(name))[2] = (select auth.uid())::text);

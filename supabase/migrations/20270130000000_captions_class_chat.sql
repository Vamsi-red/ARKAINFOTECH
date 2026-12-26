-- Subtitles for lesson videos (from a .vtt or .srt file trainers and editors upload) and a chat during live classes.

-- Subtitles, kept apart from course_resources so pages that list lessons don't load them. Readable by whoever can read
-- the lesson (course_resources' own rules decide); written only by the server.
create table if not exists public.lesson_captions (
  resource_id uuid primary key references public.course_resources on delete cascade,
  vtt text not null check (char_length(vtt) between 10 and 500000),
  updated_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.lesson_captions enable row level security;
drop policy if exists "captions read" on public.lesson_captions;
create policy "captions read" on public.lesson_captions for select to authenticated using (
  exists (select 1 from public.course_resources r where r.id = resource_id));
revoke insert, update, delete on public.lesson_captions from anon, authenticated;
grant select on public.lesson_captions to authenticated;

-- Class chat: students in the batch, its trainer and admins, while the class is on. Written only by the server.
create table if not exists public.class_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists class_messages_session on public.class_messages (session_id, created_at);
alter table public.class_messages enable row level security;
drop policy if exists "class messages read" on public.class_messages;
create policy "class messages read" on public.class_messages for select to authenticated using (
  exists (select 1 from public.class_sessions s where s.id = session_id and (public.is_admin() or public.trains_batch(s.batch_id) or public.in_batch(s.batch_id))));
revoke insert, update, delete on public.class_messages from anon, authenticated;
grant select on public.class_messages to authenticated;

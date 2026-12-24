-- Operations, inside My Work: projects that group tasks, meetings with action items (tasks), daily work reports
-- that managers read and comment on, and files on task comments (private "work-files" bucket).
-- Reads go through RLS; the app checks each change and writes with the service key.

-- meetings the signed-in person organised or was invited to (security definer: avoids RLS recursion between the two tables)
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  starts_at timestamptz not null,
  minutes int not null default 30 check (minutes between 5 and 600),
  place text check (place is null or length(place) <= 500), -- room or video link
  agenda text check (agenda is null or length(agenda) <= 4000),
  notes text check (notes is null or length(notes) <= 8000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.meeting_people (
  meeting_id uuid not null references public.meetings on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (meeting_id, user_id)
);
create index if not exists meeting_people_user_idx on public.meeting_people (user_id);
create index if not exists meetings_starts_idx on public.meetings (starts_at);

create or replace function public.my_meetings() returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from (
    select m.id from public.meetings m where m.created_by = (select auth.uid())
    union select mp.meeting_id from public.meeting_people mp where mp.user_id = (select auth.uid())
  ) x;
$$;
revoke execute on function public.my_meetings() from public, anon;
grant execute on function public.my_meetings() to authenticated;

alter table public.meetings enable row level security;
alter table public.meeting_people enable row level security;
drop policy if exists "meetings read" on public.meetings;
create policy "meetings read" on public.meetings for select using (public.is_admin() or id = any (public.my_meetings()));
drop policy if exists "meeting people read" on public.meeting_people;
create policy "meeting people read" on public.meeting_people for select using (public.is_admin() or meeting_id = any (public.my_meetings()));
drop trigger if exists meetings_touch on public.meetings;
create trigger meetings_touch before update on public.meetings for each row execute function public.touch_updated_at();
drop trigger if exists meetings_history on public.meetings;
create trigger meetings_history after insert or update or delete on public.meetings for each row execute function public.log_change();

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  details text check (details is null or length(details) <= 4000),
  owner_id uuid references public.profiles on delete set null,
  due_on date,
  status text not null default 'active' check (status in ('active', 'done')),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.projects enable row level security;
drop policy if exists "projects read" on public.projects;
create policy "projects read" on public.projects for select using (public.is_team());
drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects for each row execute function public.touch_updated_at();
drop trigger if exists projects_history on public.projects;
create trigger projects_history after insert or update or delete on public.projects for each row execute function public.log_change();

-- tasks can belong to a project or come from a meeting
alter table public.tasks add column if not exists project_id uuid references public.projects on delete set null;
alter table public.tasks add column if not exists meeting_id uuid references public.meetings on delete set null;
create index if not exists tasks_project_idx on public.tasks (project_id);
create index if not exists tasks_meeting_idx on public.tasks (meeting_id);
drop policy if exists "tasks read" on public.tasks;
-- the person doing it, whoever gave it, their managers up the line, admins, the project's owner, and the meeting's people
create policy "tasks read" on public.tasks for select using (
  assignee_id = (select auth.uid()) or created_by = (select auth.uid()) or public.is_admin() or assignee_id = any (public.my_reports())
  or (project_id is not null and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
  or (meeting_id is not null and meeting_id = any (public.my_meetings())));

-- a comment can carry a file instead of (or with) text
alter table public.task_comments add column if not exists file_path text check (file_path is null or file_path ~ '^tasks/[0-9a-f-]{36}/[^/]+$');
alter table public.task_comments alter column body set default '';
alter table public.task_comments drop constraint if exists task_comments_body_check;
alter table public.task_comments add constraint task_comments_body_check check (length(body) <= 2000 and (length(btrim(body)) > 0 or file_path is not null));

create table if not exists public.daily_reports (
  user_id uuid not null references public.profiles on delete cascade,
  day date not null,
  done text not null check (length(btrim(done)) between 1 and 4000),
  doing text check (doing is null or length(doing) <= 4000),
  blockers text check (blockers is null or length(blockers) <= 2000),
  tomorrow text check (tomorrow is null or length(tomorrow) <= 2000),
  comment text check (comment is null or length(comment) <= 2000),
  comment_by uuid references public.profiles on delete set null,
  comment_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.daily_reports enable row level security;
drop policy if exists "daily reports read" on public.daily_reports;
create policy "daily reports read" on public.daily_reports for select using (
  user_id = (select auth.uid()) or public.is_admin() or user_id = any (public.my_reports()));
create index if not exists daily_reports_day_idx on public.daily_reports (day);
drop trigger if exists daily_reports_touch on public.daily_reports;
create trigger daily_reports_touch before update on public.daily_reports for each row execute function public.touch_updated_at();

grant select on public.meetings, public.meeting_people, public.projects, public.daily_reports to authenticated;

-- files on tasks: path tasks/<task_id>/<file>; anyone who can see the task can add and open its files
insert into storage.buckets (id, name, public, file_size_limit) values ('work-files', 'work-files', false, 20971520)
on conflict (id) do nothing;
drop policy if exists "work files read" on storage.objects;
create policy "work files read" on storage.objects for select using (
  bucket_id = 'work-files' and (storage.foldername(name))[1] = 'tasks'
  and exists (select 1 from public.tasks t where t.id::text = (storage.foldername(name))[2]));
drop policy if exists "work files add" on storage.objects;
create policy "work files add" on storage.objects for insert with check (
  bucket_id = 'work-files' and (storage.foldername(name))[1] = 'tasks'
  and exists (select 1 from public.tasks t where t.id::text = (storage.foldername(name))[2]));

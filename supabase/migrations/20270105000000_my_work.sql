-- My Work: tasks people give themselves or anyone under them in the reporting lines, with comments.
-- Reads go through RLS; the app checks each change and writes with the service key.

-- everyone below the signed-in person in the reporting lines (any department; not themselves; union stops on a loop)
create or replace function public.my_reports() returns uuid[] language sql stable security definer set search_path = '' as $$
  with recursive t(id) as (
    select p.id from public.profiles p where p.reports_to = (select auth.uid()) and p.role::text <> 'student'
    union
    select p.id from public.profiles p join t on p.reports_to = t.id where p.role::text <> 'student'
  ) select coalesce(array_agg(id), '{}') from t where id <> (select auth.uid());
$$;
revoke execute on function public.my_reports() from public, anon;
grant execute on function public.my_reports() to authenticated;

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  details text check (details is null or length(details) <= 4000),
  assignee_id uuid not null references public.profiles on delete cascade,
  created_by uuid references public.profiles on delete set null,
  due_on date,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tasks enable row level security;
drop policy if exists "tasks read" on public.tasks;
-- the person doing it, whoever gave it, their managers up the line, and admins
create policy "tasks read" on public.tasks for select using (
  assignee_id = (select auth.uid()) or created_by = (select auth.uid()) or public.is_admin() or assignee_id = any (public.my_reports()));
create index if not exists tasks_assignee_idx on public.tasks (assignee_id, status);
create index if not exists tasks_created_by_idx on public.tasks (created_by);
drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_touch before update on public.tasks for each row execute function public.touch_updated_at();
drop trigger if exists tasks_history on public.tasks;
create trigger tasks_history after insert or update or delete on public.tasks for each row execute function public.log_change();

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks on delete cascade,
  author_id uuid references public.profiles on delete set null,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.task_comments enable row level security;
drop policy if exists "task comments read" on public.task_comments;
create policy "task comments read" on public.task_comments for select using (exists (select 1 from public.tasks t where t.id = task_id));
create index if not exists task_comments_task_idx on public.task_comments (task_id, created_at);

grant select on public.tasks, public.task_comments to authenticated;

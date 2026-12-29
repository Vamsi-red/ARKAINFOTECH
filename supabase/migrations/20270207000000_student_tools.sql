-- Student portal tools: projects, portfolio builder, and a log of AI calls (AI mentor, mock interview practice, resume feedback).

-- Projects: a trainer marks an assignment as a project; students see projects on their own page.
alter table public.assignments add column if not exists kind text not null default 'assignment' check (kind in ('assignment', 'project'));

-- Portfolio builder: one per student, shown at /portfolio/<slug> only while is_public is on.
create table if not exists public.portfolios (
  student_id uuid primary key references public.profiles on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  headline text not null default '' check (char_length(headline) <= 120),
  about text not null default '' check (char_length(about) <= 2000),
  skills text not null default '' check (char_length(skills) <= 600),
  projects jsonb not null default '[]' check (jsonb_typeof(projects) = 'array' and jsonb_array_length(projects) <= 6),
  github_url text check (github_url ~ '^https://' and char_length(github_url) <= 300),
  linkedin_url text check (linkedin_url ~ '^https://' and char_length(linkedin_url) <= 300),
  website_url text check (website_url ~ '^https://' and char_length(website_url) <= 300),
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.portfolios enable row level security;
drop policy if exists "portfolios own" on public.portfolios;
create policy "portfolios own" on public.portfolios for all to authenticated using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));

-- One row per AI answer: the daily limit per student and what it costs. Only the server (service key) reads and writes it.
create table if not exists public.ai_calls (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('mentor', 'interview', 'ats')),
  tokens integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_calls_user_day on public.ai_calls (user_id, created_at);
alter table public.ai_calls enable row level security;
revoke all on public.ai_calls from anon, authenticated;

-- "Delete my data" (erase_student) keeps the profile row and sets erased_at: take these two with it.
create or replace function public.erase_student_tools() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.portfolios where student_id = new.id;
  delete from public.ai_calls where user_id = new.id;
  return new;
end $$;
drop trigger if exists profiles_erase_tools on public.profiles;
create trigger profiles_erase_tools after update of erased_at on public.profiles
  for each row when (new.erased_at is not null and old.erased_at is null) execute function public.erase_student_tools();
revoke execute on function public.erase_student_tools() from public, anon, authenticated;

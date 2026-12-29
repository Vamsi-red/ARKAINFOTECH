-- Resume builder: one resume per student (contact details come from the profile; the rest is kept here as one JSON object).
create table if not exists public.resumes (
  student_id uuid primary key references public.profiles on delete cascade,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 32000),
  updated_at timestamptz not null default now()
);
alter table public.resumes enable row level security;
drop policy if exists "resumes own" on public.resumes;
create policy "resumes own" on public.resumes for all to authenticated using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));

-- "Delete my data" takes the resume too.
create or replace function public.erase_student_tools() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.portfolios where student_id = new.id;
  delete from public.resumes where student_id = new.id;
  delete from public.ai_calls where user_id = new.id;
  return new;
end $$;
revoke execute on function public.erase_student_tools() from public, anon, authenticated;

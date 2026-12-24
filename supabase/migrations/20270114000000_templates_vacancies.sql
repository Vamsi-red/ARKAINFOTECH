-- Message templates can also go out as an email: an optional subject (empty = the template's name).
alter table public.message_templates add column if not exists subject text check (char_length(subject) <= 150);

-- Vacant positions on the org chart: a job not filled yet, shown under the person it will report to
-- (or in its department when it reports to no one yet). Admins add and remove them; leaders see the ones in their tree.
create table if not exists public.vacancies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  sales_level text check (sales_level in ('bda', 'tl', 'stl', 'sm')),
  department_id uuid references public.departments (id) on delete set null,
  reports_to uuid references public.profiles (id) on delete set null,
  note text check (char_length(note) <= 300),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.vacancies enable row level security;
drop policy if exists "admin vacancies all" on public.vacancies;
create policy "admin vacancies all" on public.vacancies for all using (public.is_admin()) with check (public.is_admin());
drop trigger if exists vacancies_history on public.vacancies;
create trigger vacancies_history after insert or update or delete on public.vacancies for each row execute function public.log_change();

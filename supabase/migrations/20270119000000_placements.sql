-- Placements: a Placements team role (portal /placement-cell), companies with their contacts and a log of every call and
-- email, openings (job and internship requirements), students' applications through to the offer and joining, and interview
-- rounds. Students apply and follow it all from Career in their portal. People only read here: the app checks each step and
-- writes with the service key; recorded_by names who did it in the history.
-- (role::text comparisons, because a new enum value can't be used in the transaction that adds it.)
alter type public.app_role add value if not exists 'placement';

create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts', 'placement') and not is_demo);
$$;
drop policy if exists "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts', 'placement'));

create or replace function public.is_placement() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'placement') and not is_demo);
$$;
revoke execute on function public.is_placement() from public, anon;
grant execute on function public.is_placement() to authenticated;

-- new Placements team members land in the Placements department
create or replace function public.stamp_staff_details() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role::text <> 'student' and old.role::text = 'student' then
    if new.employee_code is null then
      loop
        new.employee_code := 'ARK' || lpad(nextval('public.employee_code_seq')::text, 4, '0');
        exit when not exists (select 1 from public.profiles where employee_code = new.employee_code);
      end loop;
    end if;
    new.joined_on := coalesce(new.joined_on, (now() at time zone 'Asia/Kolkata')::date);
    if new.department_id is null then
      select id into new.department_id from public.departments
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' when 'hr' then 'HR'
        when 'accounts' then 'Finance' when 'placement' then 'Placements' end;
    end if;
  end if;
  return new;
end $$;

-- Companies that hire our students, with the HR contact.
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  website text check (website ~ '^https?://' and char_length(website) <= 300),
  industry text check (char_length(industry) <= 60),
  city text check (char_length(city) <= 60),
  contact_name text check (char_length(contact_name) <= 80),
  contact_role text check (char_length(contact_role) <= 80),
  contact_email text check (char_length(contact_email) <= 120),
  contact_phone text check (char_length(contact_phone) <= 20),
  notes text check (char_length(notes) <= 2000),
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists companies_name_key on public.companies (lower(btrim(name)));
alter table public.companies enable row level security;
drop policy if exists "companies read" on public.companies;
create policy "companies read" on public.companies for select using (public.is_placement());
drop trigger if exists companies_history on public.companies;
create trigger companies_history after insert or update or delete on public.companies for each row execute function public.log_change();

-- Every call, email and visit with a company.
create table if not exists public.company_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  note text not null check (char_length(btrim(note)) between 1 and 1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists company_notes_company_idx on public.company_notes (company_id, created_at desc);
alter table public.company_notes enable row level security;
drop policy if exists "company notes read" on public.company_notes;
create policy "company notes read" on public.company_notes for select using (public.is_placement());

-- Openings: a company's job or internship requirement. courses = which courses' students it's for (empty: any course).
create table if not exists public.openings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  kind text not null default 'job' check (kind in ('job', 'internship')),
  location text check (char_length(location) <= 80),
  package text check (char_length(package) <= 60),
  positions smallint not null default 1 check (positions between 1 and 500),
  courses uuid[] not null default '{}',
  requirements text check (char_length(requirements) <= 2000),
  apply_by date,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists openings_status_idx on public.openings (status, apply_by);
alter table public.openings enable row level security;
drop policy if exists "openings read" on public.openings;
create policy "openings read" on public.openings for select using (public.is_placement());
drop trigger if exists openings_history on public.openings;
create trigger openings_history after insert or update or delete on public.openings for each row execute function public.log_change();

-- A student's application to an opening: applied → shortlisted → interviewing → offered → placed (joined), or rejected / withdrawn.
-- offer_ctc is the yearly package in paise.
create table if not exists public.placement_applications (
  id uuid primary key default gen_random_uuid(),
  opening_id uuid not null references public.openings on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  status text not null default 'applied' check (status in ('applied', 'shortlisted', 'interview', 'offered', 'placed', 'rejected', 'withdrawn')),
  note text check (char_length(note) <= 500),
  offer_ctc integer check (offer_ctc >= 0),
  offer_date date,
  joining_date date,
  applied_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (opening_id, student_id)
);
create index if not exists placement_applications_student_idx on public.placement_applications (student_id);
alter table public.placement_applications enable row level security;
drop policy if exists "applications read" on public.placement_applications;
create policy "applications read" on public.placement_applications for select using (student_id = (select auth.uid()) or public.is_placement());
drop trigger if exists placement_applications_history on public.placement_applications;
create trigger placement_applications_history after insert or update or delete on public.placement_applications for each row execute function public.log_change();

-- Interview rounds for an application. at is stored in UTC and shown in IST; place is the meeting link or the address.
create table if not exists public.placement_interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.placement_applications on delete cascade,
  round text not null check (char_length(btrim(round)) between 1 and 60),
  at timestamptz not null,
  mode text not null default 'online' check (mode in ('online', 'in_person', 'phone')),
  place text check (char_length(place) <= 300),
  result text not null default 'pending' check (result in ('pending', 'passed', 'failed', 'no_show')),
  feedback text check (char_length(feedback) <= 1000),
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists placement_interviews_at_idx on public.placement_interviews (at);
create index if not exists placement_interviews_application_idx on public.placement_interviews (application_id);
alter table public.placement_interviews enable row level security;
drop policy if exists "placement interviews read" on public.placement_interviews;
create policy "placement interviews read" on public.placement_interviews for select using (public.is_placement()
  or exists (select 1 from public.placement_applications a where a.id = placement_interviews.application_id and a.student_id = (select auth.uid())));
drop trigger if exists placement_interviews_history on public.placement_interviews;
create trigger placement_interviews_history after insert or update or delete on public.placement_interviews for each row execute function public.log_change();

-- A student's placement details: their skills, and whether they're in the placement pool. status null = automatic (eligible once
-- they've completed a course); the Placements team can mark them eligible or not eligible, and students can opt out.
create table if not exists public.placement_students (
  student_id uuid primary key references public.profiles on delete cascade,
  skills text check (char_length(skills) <= 500),
  status text check (status in ('eligible', 'not_eligible', 'opted_out')),
  note text check (char_length(note) <= 300),
  updated_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.placement_students enable row level security;
drop policy if exists "placement students read" on public.placement_students;
create policy "placement students read" on public.placement_students for select using (student_id = (select auth.uid()) or public.is_placement());

-- The website's placed-student records: the Placements team keeps them too, and a placed application adds one (private until
-- the student agrees to be shown).
alter table public.placements add column if not exists application_id uuid unique references public.placement_applications on delete set null;
drop policy if exists "placements team" on public.placements;
create policy "placements team" on public.placements for all using (public.is_placement()) with check (public.is_placement());
-- ...and add student photos and company logos for them
drop policy if exists "public media placement write" on storage.objects;
create policy "public media placement write" on storage.objects for insert with check (
  bucket_id = 'public-media' and public.is_placement() and (storage.foldername(name))[1] in ('placements', 'logos'));

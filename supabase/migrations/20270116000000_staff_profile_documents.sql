-- Employee profile: work location (set by HR) and an emergency contact (the employee or HR).
-- Date of birth, address and city already exist on profiles (students use them too).
alter table public.profiles
  add column if not exists work_location text check (char_length(work_location) <= 80),
  add column if not exists emergency_name text check (char_length(emergency_name) <= 80),
  add column if not exists emergency_relation text check (char_length(emergency_relation) <= 40),
  add column if not exists emergency_phone text check (char_length(emergency_phone) <= 20);

-- Staff documents: files under staff/<their id>/ in a private bucket. Employees add their resume, ID, certificates and photo;
-- HR also adds offer, appointment and experience letters. The employee and HR (and admins) can see them; HR marks them verified.
-- Writes go through server actions with the service client after those checks.
create table if not exists public.staff_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('resume', 'id_proof', 'certificate', 'photo', 'offer_letter', 'appointment_letter', 'experience_letter', 'other')),
  file_path text not null unique check (file_path ~ '^staff/[0-9a-f-]{36}/[^/]+$'),
  note text check (char_length(note) <= 120),
  added_by uuid references public.profiles on delete set null,
  verified_at timestamptz,
  verified_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (split_part(file_path, '/', 2) = user_id::text)
);
create index if not exists staff_documents_user_idx on public.staff_documents (user_id, created_at desc);
alter table public.staff_documents enable row level security;
drop policy if exists "staff documents read" on public.staff_documents;
create policy "staff documents read" on public.staff_documents for select using (user_id = (select auth.uid()) or public.is_hr());
drop trigger if exists staff_documents_history on public.staff_documents;
create trigger staff_documents_history after insert or update or delete on public.staff_documents for each row execute function public.log_change();

insert into storage.buckets (id, name, public, file_size_limit) values ('staff-files', 'staff-files', false, 10485760)
on conflict (id) do nothing;
drop policy if exists "staff files read" on storage.objects;
create policy "staff files read" on storage.objects for select using (
  bucket_id = 'staff-files' and (storage.foldername(name))[1] = 'staff'
  and ((storage.foldername(name))[2] = (select auth.uid())::text or public.is_hr()));
drop policy if exists "staff files add" on storage.objects;
create policy "staff files add" on storage.objects for insert with check (
  bucket_id = 'staff-files' and (storage.foldername(name))[1] = 'staff'
  and ((storage.foldername(name))[2] = (select auth.uid())::text or public.is_hr()));

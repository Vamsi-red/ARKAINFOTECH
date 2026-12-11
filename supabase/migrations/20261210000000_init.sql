-- Arka Infotech platform schema: courses, students, enquiries, enrolments, payments, content.
-- Money is stored in whole rupees on courses and in paise on payments (Razorpay's unit).

create type public.app_role as enum ('student', 'admin');
create type public.enquiry_status as enum ('new', 'contacted', 'interested', 'enrolled', 'closed');
create type public.payment_status as enum ('created', 'paid', 'failed', 'refunded');

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

/* ---------------- profiles ---------------- */
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text,
  phone text check (char_length(phone) <= 20),
  role public.app_role not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;

-- every new auth user gets a student profile; role can only be raised by an admin or the service role
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''), new.email, left(new.raw_user_meta_data ->> 'phone', 20));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role is distinct from old.role and (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'Only admins can change roles';
  end if;
  if new.email is distinct from old.email and (select auth.uid()) is not null and not public.is_admin() then
    new.email = old.email;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_role();

/* ---------------- catalogue ---------------- */
create table public.tracks (
  slug text primary key check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  lede text not null default '',
  image_url text,
  sort_order int not null default 0
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title text not null check (char_length(title) between 2 and 160),
  track text not null references public.tracks (slug) on update cascade,
  mode text not null default 'Self-Paced',
  summary text not null default '',
  description text not null default '',
  fee integer not null check (fee >= 0),
  original_fee integer check (original_fee is null or original_fee >= 0),
  duration text not null default '',
  skills text[] not null default '{}',
  included text[] not null default '{Practical learning,Live projects,Certification}',
  syllabus jsonb not null default '[]'::jsonb check (jsonb_typeof(syllabus) = 'array'),
  syllabus_pdf_url text,
  image_url text,
  published boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger courses_touch before update on public.courses for each row execute function public.touch_updated_at();

create table public.trainers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  title text not null default '',
  bio text not null default '',
  photo_url text,
  linkedin_url text,
  published boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create table public.course_trainers (
  course_id uuid not null references public.courses on delete cascade,
  trainer_id uuid not null references public.trainers on delete cascade,
  primary key (course_id, trainer_id)
);

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role text not null default '',
  quote text not null,
  course_id uuid references public.courses on delete set null,
  published boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.site_content (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create trigger site_content_touch before update on public.site_content for each row execute function public.touch_updated_at();

/* ---------------- enquiries ---------------- */
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  phone text not null check (char_length(phone) between 6 and 20),
  email text check (email is null or char_length(email) <= 200),
  course_id uuid references public.courses on delete set null,
  course_label text,
  message text check (message is null or char_length(message) <= 2000),
  status public.enquiry_status not null default 'new',
  notes text,
  source text not null default 'website',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger enquiries_touch before update on public.enquiries for each row execute function public.touch_updated_at();
create index enquiries_created_idx on public.enquiries (created_at desc);
create index enquiries_status_idx on public.enquiries (status);

/* ---------------- payments + enrolments ---------------- */
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete restrict,
  course_id uuid not null references public.courses on delete restrict,
  amount integer not null check (amount > 0), -- paise
  currency text not null default 'INR',
  status public.payment_status not null default 'created',
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  method text,
  error_code text,
  error_description text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger payments_touch before update on public.payments for each row execute function public.touch_updated_at();
create index payments_student_idx on public.payments (student_id, created_at desc);

create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete restrict,
  payment_id uuid references public.payments on delete set null,
  source text not null default 'payment' check (source in ('payment', 'manual')),
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  unique (student_id, course_id)
);

create table public.course_resources (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  title text not null,
  kind text not null default 'link' check (kind in ('link', 'video', 'file', 'note')),
  url text,
  file_path text, -- object path in the private "course-files" bucket
  body text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create or replace function public.is_enrolled(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where course_id = c and student_id = (select auth.uid()) and status = 'active');
$$;

/* ---------------- row level security ---------------- */
alter table public.profiles enable row level security;
alter table public.tracks enable row level security;
alter table public.courses enable row level security;
alter table public.trainers enable row level security;
alter table public.course_trainers enable row level security;
alter table public.testimonials enable row level security;
alter table public.site_content enable row level security;
alter table public.enquiries enable row level security;
alter table public.payments enable row level security;
alter table public.enrolments enable row level security;
alter table public.course_resources enable row level security;

create policy "own profile or admin" on public.profiles for select using (id = (select auth.uid()) or public.is_admin());
create policy "update own profile or admin" on public.profiles for update using (id = (select auth.uid()) or public.is_admin()) with check (id = (select auth.uid()) or public.is_admin());

create policy "tracks readable" on public.tracks for select using (true);
create policy "tracks admin" on public.tracks for all using (public.is_admin()) with check (public.is_admin());

create policy "published courses readable" on public.courses for select using (published or public.is_admin() or public.is_enrolled(id));
create policy "courses admin" on public.courses for all using (public.is_admin()) with check (public.is_admin());

create policy "published trainers readable" on public.trainers for select using (published or public.is_admin());
create policy "trainers admin" on public.trainers for all using (public.is_admin()) with check (public.is_admin());
create policy "course trainers readable" on public.course_trainers for select using (true);
create policy "course trainers admin" on public.course_trainers for all using (public.is_admin()) with check (public.is_admin());

create policy "published testimonials readable" on public.testimonials for select using (published or public.is_admin());
create policy "testimonials admin" on public.testimonials for all using (public.is_admin()) with check (public.is_admin());

create policy "content readable" on public.site_content for select using (true);
create policy "content admin" on public.site_content for all using (public.is_admin()) with check (public.is_admin());

-- enquiries are inserted by the server (service role) after validation; only admins read them
create policy "enquiries admin" on public.enquiries for all using (public.is_admin()) with check (public.is_admin());

-- payments are written only by the server (service role) after Razorpay verification
create policy "own payments or admin" on public.payments for select using (student_id = (select auth.uid()) or public.is_admin());

create policy "own enrolments or admin" on public.enrolments for select using (student_id = (select auth.uid()) or public.is_admin());
create policy "enrolments admin" on public.enrolments for all using (public.is_admin()) with check (public.is_admin());

create policy "resources for enrolled or admin" on public.course_resources for select using (public.is_admin() or public.is_enrolled(course_id));
create policy "resources admin" on public.course_resources for all using (public.is_admin()) with check (public.is_admin());

/* ---------------- storage ---------------- */
-- public-media: course images, trainer photos, syllabus PDFs (public read, admin write)
-- course-files: learning resources (enrolled students + admins), path = <course_id>/<file>
insert into storage.buckets (id, name, public, file_size_limit) values
  ('public-media', 'public-media', true, 20971520),
  ('course-files', 'course-files', false, 104857600)
on conflict (id) do nothing;

create policy "public media read" on storage.objects for select using (bucket_id = 'public-media');
create policy "public media admin write" on storage.objects for insert with check (bucket_id = 'public-media' and public.is_admin());
create policy "public media admin update" on storage.objects for update using (bucket_id = 'public-media' and public.is_admin());
create policy "public media admin delete" on storage.objects for delete using (bucket_id = 'public-media' and public.is_admin());

create policy "course files read" on storage.objects for select using (
  bucket_id = 'course-files' and (public.is_admin() or (storage.foldername(name))[1] in (
    select course_id::text from public.enrolments where student_id = (select auth.uid()) and status = 'active')));
create policy "course files admin write" on storage.objects for insert with check (bucket_id = 'course-files' and public.is_admin());
create policy "course files admin update" on storage.objects for update using (bucket_id = 'course-files' and public.is_admin());
create policy "course files admin delete" on storage.objects for delete using (bucket_id = 'course-files' and public.is_admin());

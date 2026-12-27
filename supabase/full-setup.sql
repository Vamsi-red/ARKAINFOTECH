-- Arka Infotech: complete database setup for a NEW Supabase project.
-- Paste into SQL Editor → Run once. Creates all tables, security rules, storage buckets and functions.

-- ===== 20261210000000_init.sql =====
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

-- ===== 20261211000000_demo_accounts.sql =====
-- View-only demo accounts. A demo admin can read everything an admin can (is_staff),
-- but every write policy still requires is_admin(), which excludes demo accounts.

alter table public.profiles add column is_demo boolean not null default false;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and not is_demo);
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;

-- users can't flip their own role or demo flag (only admins / the service role can)
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo then
      raise exception 'Only admins can change roles';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
  end if;
  return new;
end $$;

-- demo profiles can't be edited by their own users at all
drop policy "update own profile or admin" on public.profiles;
create policy "update own profile or admin" on public.profiles for update
  using ((id = (select auth.uid()) and not is_demo) or public.is_admin())
  with check ((id = (select auth.uid()) and not is_demo) or public.is_admin());

-- read policies: staff (incl. demo admin) can read
drop policy "own profile or admin" on public.profiles;
create policy "own profile or staff" on public.profiles for select using (id = (select auth.uid()) or public.is_staff());
drop policy "published courses readable" on public.courses;
create policy "published courses readable" on public.courses for select using (published or public.is_staff() or public.is_enrolled(id));
drop policy "published trainers readable" on public.trainers;
create policy "published trainers readable" on public.trainers for select using (published or public.is_staff());
drop policy "published testimonials readable" on public.testimonials;
create policy "published testimonials readable" on public.testimonials for select using (published or public.is_staff());
create policy "enquiries staff read" on public.enquiries for select using (public.is_staff());
drop policy "own payments or admin" on public.payments;
create policy "own payments or staff" on public.payments for select using (student_id = (select auth.uid()) or public.is_staff());
drop policy "own enrolments or admin" on public.enrolments;
create policy "own enrolments or staff" on public.enrolments for select using (student_id = (select auth.uid()) or public.is_staff());
drop policy "resources for enrolled or admin" on public.course_resources;
create policy "resources for enrolled or staff" on public.course_resources for select using (public.is_staff() or public.is_enrolled(course_id));
drop policy "course files read" on storage.objects;
create policy "course files read" on storage.objects for select using (
  bucket_id = 'course-files' and (public.is_staff() or (storage.foldername(name))[1] in (
    select course_id::text from public.enrolments where student_id = (select auth.uid()) and status = 'active')));

-- ===== 20261212000000_sales_features.sql =====
-- Sales features: batches with seat limits, coupon / referral codes, sample lessons.

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  name text not null check (char_length(name) between 2 and 80),   -- e.g. "January weekend batch"
  starts_on date not null,
  schedule text not null default '',                               -- e.g. "Sat & Sun, 10am–1pm IST"
  seats integer check (seats is null or seats > 0),                -- null = unlimited
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index batches_course_idx on public.batches (course_id, starts_on);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,30}$'),
  description text not null default '',
  kind text not null check (kind in ('percent', 'amount')),
  value integer not null check (value > 0),                        -- percent (1-100) or whole rupees
  course_id uuid references public.courses on delete cascade,      -- null = any course
  referrer text,                                                    -- who the code belongs to (referral tracking)
  max_uses integer check (max_uses is null or max_uses > 0),
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);

alter table public.payments
  add column batch_id uuid references public.batches on delete set null,
  add column coupon_id uuid references public.coupons on delete set null,
  add column list_amount integer check (list_amount is null or list_amount > 0); -- paise before discount
alter table public.enrolments add column batch_id uuid references public.batches on delete set null;
alter table public.courses add column sample_url text;

-- seats already taken in a batch (readable by anyone so the site can show "12 seats left")
create or replace function public.seats_taken(b uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.enrolments where batch_id = b and status = 'active';
$$;

alter table public.batches enable row level security;
alter table public.coupons enable row level security;
create policy "published batches readable" on public.batches for select using (published or public.is_staff());
create policy "batches admin" on public.batches for all using (public.is_admin()) with check (public.is_admin());
-- coupons are checked on the server; only staff can list them
create policy "coupons staff read" on public.coupons for select using (public.is_staff());
create policy "coupons admin" on public.coupons for all using (public.is_admin()) with check (public.is_admin());

-- Offer popup (Admin → Website content → Offer popup). Edit text, code, end date and triggers there.
insert into public.site_content (key, value) values ('offer_popup', '{"enabled":"yes","eyebrow":"Special offer","title":"Save ₹1,000 on every course","subtitle":"Self-paced ₹4,500 · Mentor-led ₹6,500 — practical Data Science & DevOps training with live projects.","code":"","ends_at":"","button":"Claim the offer","scroll_percent":"45","delay_seconds":"25","show_again_days":"3"}')
on conflict (key) do nothing;

-- ===== 20261213000000_manager_blog.sql =====
-- Content managers + blog.
-- Managers edit courses, blog, trainers, testimonials and website text. They never see
-- enquiries, students, payments or coupons (those stay is_admin / is_staff only).

alter type public.app_role add value if not exists 'manager';

-- role::text comparisons so this file can run in one transaction with the ALTER TYPE above
create or replace function public.is_editor() returns boolean           -- can change content
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo and role::text in ('admin', 'manager'));
$$;
create or replace function public.is_content_reader() returns boolean   -- can see drafts (incl. demo admin)
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager'));
$$;

-- content write policies: admin -> editor
drop policy "tracks admin" on public.tracks;
create policy "tracks editor" on public.tracks for all using (public.is_editor()) with check (public.is_editor());
drop policy "courses admin" on public.courses;
create policy "courses editor" on public.courses for all using (public.is_editor()) with check (public.is_editor());
drop policy "trainers admin" on public.trainers;
create policy "trainers editor" on public.trainers for all using (public.is_editor()) with check (public.is_editor());
drop policy "course trainers admin" on public.course_trainers;
create policy "course trainers editor" on public.course_trainers for all using (public.is_editor()) with check (public.is_editor());
drop policy "testimonials admin" on public.testimonials;
create policy "testimonials editor" on public.testimonials for all using (public.is_editor()) with check (public.is_editor());
drop policy "content admin" on public.site_content;
create policy "content editor" on public.site_content for all using (public.is_editor()) with check (public.is_editor());
drop policy "resources admin" on public.course_resources;
create policy "resources editor" on public.course_resources for all using (public.is_editor()) with check (public.is_editor());
drop policy "batches admin" on public.batches;
create policy "batches editor" on public.batches for all using (public.is_editor()) with check (public.is_editor());

-- content read policies: managers see drafts too
drop policy "published courses readable" on public.courses;
create policy "published courses readable" on public.courses for select using (published or public.is_staff() or public.is_content_reader() or public.is_enrolled(id));
drop policy "published trainers readable" on public.trainers;
create policy "published trainers readable" on public.trainers for select using (published or public.is_content_reader());
drop policy "published testimonials readable" on public.testimonials;
create policy "published testimonials readable" on public.testimonials for select using (published or public.is_content_reader());
drop policy "published batches readable" on public.batches;
create policy "published batches readable" on public.batches for select using (published or public.is_content_reader());
drop policy "resources for enrolled or staff" on public.course_resources;
create policy "resources for enrolled or staff" on public.course_resources for select using (public.is_content_reader() or public.is_enrolled(course_id));

-- storage: editors upload course images, syllabus PDFs, blog covers and course files
drop policy "public media admin write" on storage.objects;
drop policy "public media admin update" on storage.objects;
drop policy "public media admin delete" on storage.objects;
create policy "public media editor write" on storage.objects for insert with check (bucket_id = 'public-media' and public.is_editor());
create policy "public media editor update" on storage.objects for update using (bucket_id = 'public-media' and public.is_editor());
create policy "public media editor delete" on storage.objects for delete using (bucket_id = 'public-media' and public.is_editor());
drop policy "course files read" on storage.objects;
drop policy "course files admin write" on storage.objects;
drop policy "course files admin update" on storage.objects;
drop policy "course files admin delete" on storage.objects;
create policy "course files read" on storage.objects for select using (
  bucket_id = 'course-files' and (public.is_content_reader() or (storage.foldername(name))[1] in (
    select course_id::text from public.enrolments where student_id = (select auth.uid()) and status = 'active')));
create policy "course files editor write" on storage.objects for insert with check (bucket_id = 'course-files' and public.is_editor());
create policy "course files editor update" on storage.objects for update using (bucket_id = 'course-files' and public.is_editor());
create policy "course files editor delete" on storage.objects for delete using (bucket_id = 'course-files' and public.is_editor());

-- blog
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title text not null check (char_length(title) between 3 and 200),
  excerpt text not null default '' check (char_length(excerpt) <= 400),
  body text not null default '',                       -- simple markdown
  cover_url text,
  tags text[] not null default '{}',
  author_name text not null default '',
  seo_title text,
  seo_description text,
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger posts_touch before update on public.posts for each row execute function public.touch_updated_at();
create index posts_published_idx on public.posts (published, published_at desc);
alter table public.posts enable row level security;
create policy "published posts readable" on public.posts for select using (published or public.is_content_reader());
create policy "posts editor" on public.posts for all using (public.is_editor()) with check (public.is_editor());

-- ===== 20261214000000_hardening.sql =====
-- Security advisor fixes before launch.

-- Trigger-only functions must not be callable through the API (/rest/v1/rpc/...).
revoke execute on function public.guard_profile_role() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Fixed search_path for the updated_at trigger.
alter function public.touch_updated_at() set search_path = '';

-- Note: is_admin / is_staff / is_editor / is_content_reader / is_enrolled / seats_taken stay
-- executable on purpose: RLS policies call them as the visitor, and they only reveal facts
-- about the caller (or public seat counts).

-- ===== 20270101000000_track_branch.sql =====
-- Each track (domain) belongs to a branch, used to group domains on the registration form.
-- Existing tracks (Data Science, DevOps, …) are CSE / IT. Allowed values: src/lib/branches.ts.
alter table public.tracks add column if not exists branch text not null default 'CSE / IT';

-- ===== 20270102000000_sales_hierarchy.sql =====
-- Sales hierarchy: BDA → Team Leader → Senior Team Leader → Sales Manager → Admin.
-- Still counsellor accounts; the level and the reporting line decide whose leads and numbers each person sees:
-- their own plus everyone below them. A Sales Manager reports to Admin (reports_to = null).
alter table public.profiles
  add column if not exists sales_level text not null default 'bda' check (sales_level in ('bda', 'tl', 'stl', 'sm')),
  add column if not exists reports_to uuid references public.profiles on delete set null check (reports_to <> id);

-- today's team leads become Team Leaders; is_team_lead stays, kept equal to "level above BDA" by the app
update public.profiles set sales_level = 'tl' where is_team_lead and sales_level = 'bda';

-- only admins may change roles, levels or reporting lines (people may set their own leave)
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to then
      raise exception 'Only admins can change roles';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

-- the signed-in salesperson and everyone below them (union stops on any loop in the reporting lines)
create or replace function public.my_sales_tree() returns uuid[] language sql stable security definer set search_path = '' as $$
  with recursive t(id) as (
    select id from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and not is_demo
    union
    select p.id from public.profiles p join t on p.reports_to = t.id where p.role::text = 'counsellor'
  ) select coalesce(array_agg(id), '{}') from t;
$$;
revoke execute on function public.my_sales_tree() from public, anon;
grant execute on function public.my_sales_tree() to authenticated;

-- a leader = any level above BDA
create or replace function public.is_sales_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and sales_level <> 'bda' and not is_demo);
$$;

-- leaders see and reassign the leads of their own tree (was: every lead)
drop policy if exists "sales lead leads read" on public.enquiries;
drop policy if exists "sales lead leads update" on public.enquiries;
create policy "sales lead leads read" on public.enquiries for select using (public.is_sales_lead() and owner_id = any (public.my_sales_tree()));
create policy "sales lead leads update" on public.enquiries for update
  using (public.is_sales_lead() and owner_id = any (public.my_sales_tree()))
  with check (public.is_sales_lead() and (owner_id = any (public.my_sales_tree()) or owner_id is null));

create index if not exists profiles_reports_to_idx on public.profiles (reports_to) where reports_to is not null;

-- Organisation foundation: departments (each with an optional head) and employee details on every staff profile.
-- "Reports to" (profiles.reports_to) already exists from the sales hierarchy and now applies to all staff.
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 60),
  head_id uuid references public.profiles on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.departments enable row level security;
drop policy if exists "team departments read" on public.departments;
drop policy if exists "admin departments write" on public.departments;
create policy "team departments read" on public.departments for select using (public.is_team());
create policy "admin departments write" on public.departments for all using (public.is_admin()) with check (public.is_admin());
drop trigger if exists departments_history on public.departments;
create trigger departments_history after insert or update or delete on public.departments for each row execute function public.log_change();

insert into public.departments (name, sort_order) values
  ('Sales', 1), ('Academics', 2), ('Content', 3), ('HR', 4), ('Operations', 5), ('Finance', 6), ('Placements', 7), ('Marketing', 8)
on conflict (name) do nothing;

alter table public.profiles
  add column if not exists employee_code text unique check (employee_code is null or employee_code ~ '^[A-Za-z0-9-]{1,20}$'),
  add column if not exists department_id uuid references public.departments on delete set null,
  add column if not exists designation text check (designation is null or length(designation) <= 80),
  add column if not exists joined_on date,
  add column if not exists employment_type text not null default 'full_time' check (employment_type in ('full_time', 'part_time', 'intern', 'contract')),
  add column if not exists employment_status text not null default 'active' check (employment_status in ('probation', 'active', 'notice'));
create index if not exists profiles_department_idx on public.profiles (department_id) where department_id is not null;

-- existing staff: an employee ID in joining order (ARK0001…), joined on their account date, and a department by role
with s as (select id, row_number() over (order by created_at, id) n from public.profiles where role::text <> 'student' and employee_code is null)
update public.profiles p set employee_code = 'ARK' || lpad(((select count(*) from public.profiles where employee_code is not null) + s.n)::text, 4, '0'),
  joined_on = coalesce(p.joined_on, (p.created_at at time zone 'Asia/Kolkata')::date)
from s where p.id = s.id;
update public.profiles p set department_id = d.id from public.departments d
where p.department_id is null and d.name = case p.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' end;

create sequence if not exists public.employee_code_seq;
select setval('public.employee_code_seq', (select count(*) from public.profiles where employee_code is not null) + 1, false);

-- someone joining the team (role leaves 'student') gets the next free employee ID, today as joining date and a department by role.
-- Named to run after profiles_guard (triggers fire in name order), so the guard only judges what the user sent.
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
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' end;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.stamp_staff_details() from public, anon, authenticated;
drop trigger if exists profiles_staff_details on public.profiles;
create trigger profiles_staff_details before update on public.profiles for each row execute function public.stamp_staff_details();

-- only admins may change roles, levels, reporting lines or employee details (people may set their own leave)
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to
      or new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status then
      raise exception 'Only admins can change roles';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

-- HR v1: an HR role (portal /hr), staff check-in/out, leave requests (employee → reporting manager → HR), and holidays.
-- Employees never write these tables directly: the app checks each step and writes with the service key.
-- (role::text comparisons, because a new enum value can't be used in the transaction that adds it.)
alter type public.app_role add value if not exists 'hr';

-- HR is part of the team: sees staff profiles and departments like everyone on the team
create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr') and not is_demo);
$$;
drop policy if exists "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr'));

create or replace function public.is_hr() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'hr') and not is_demo);
$$;
revoke execute on function public.is_hr() from public, anon;
grant execute on function public.is_hr() to authenticated;

-- HR keeps employee details (ID, department, designation, joining date, type, status) of team members;
-- roles, sales levels and reporting lines stay with admins
drop policy if exists "hr staff update" on public.profiles;
create policy "hr staff update" on public.profiles for update using (public.is_hr() and role::text <> 'student') with check (public.is_hr() and role::text <> 'student');
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to then
      raise exception 'Only admins can change roles';
    end if;
    if not public.is_hr() and (new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status) then
      raise exception 'Only admins and HR can change employee details';
    end if;
    if (select auth.uid()) <> old.id and (new.full_name is distinct from old.full_name or new.phone is distinct from old.phone or new.on_leave is distinct from old.on_leave) then
      raise exception 'Only admins can change someone else''s profile';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

-- new HR team members land in the HR department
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
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' when 'hr' then 'HR' end;
    end if;
  end if;
  return new;
end $$;

-- one row per person per working day: check-in / check-out times (IST day), work from home, HR's note on corrections
create table if not exists public.staff_attendance (
  user_id uuid not null references public.profiles on delete cascade,
  day date not null,
  check_in timestamptz,
  check_out timestamptz check (check_out is null or check_in is null or check_out >= check_in),
  wfh boolean not null default false,
  note text check (note is null or length(note) <= 300),
  edited_by uuid references public.profiles on delete set null,
  primary key (user_id, day)
);
alter table public.staff_attendance enable row level security;
drop policy if exists "own attendance read" on public.staff_attendance;
drop policy if exists "hr attendance" on public.staff_attendance;
create policy "own attendance read" on public.staff_attendance for select using (user_id = (select auth.uid()));
create policy "hr attendance" on public.staff_attendance for all using (public.is_hr()) with check (public.is_hr());
create index if not exists staff_attendance_day_idx on public.staff_attendance (day);

-- leave: waits for the reporting manager ('manager'), then HR ('hr'); someone reporting straight to Admin goes to HR
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('casual', 'sick', 'earned', 'unpaid', 'wfh')),
  from_day date not null,
  to_day date not null check (to_day >= from_day),
  half_day boolean not null default false check (not half_day or from_day = to_day),
  days numeric(4, 1) not null check (days > 0),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'hr' check (status in ('manager', 'hr', 'approved', 'rejected', 'cancelled')),
  manager_id uuid references public.profiles on delete set null,
  manager_at timestamptz,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now()
);
alter table public.leave_requests enable row level security;
drop policy if exists "own leave read" on public.leave_requests;
drop policy if exists "manager leave read" on public.leave_requests;
drop policy if exists "hr leave" on public.leave_requests;
create policy "own leave read" on public.leave_requests for select using (user_id = (select auth.uid()));
create policy "manager leave read" on public.leave_requests for select using (manager_id = (select auth.uid()));
create policy "hr leave" on public.leave_requests for all using (public.is_hr()) with check (public.is_hr());
create index if not exists leave_requests_user_idx on public.leave_requests (user_id, from_day);
create index if not exists leave_requests_open_idx on public.leave_requests (status) where status in ('manager', 'hr');
drop trigger if exists leave_requests_history on public.leave_requests;
create trigger leave_requests_history after insert or update or delete on public.leave_requests for each row execute function public.log_change();

create table if not exists public.holidays (
  day date primary key,
  name text not null check (length(btrim(name)) between 1 and 80)
);
alter table public.holidays enable row level security;
drop policy if exists "team holidays read" on public.holidays;
drop policy if exists "hr holidays" on public.holidays;
create policy "team holidays read" on public.holidays for select using (public.is_team());
create policy "hr holidays" on public.holidays for all using (public.is_hr()) with check (public.is_hr());

grant select, insert, update, delete on public.staff_attendance, public.leave_requests, public.holidays to authenticated;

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

-- Notifications: the bell in every staff portal. The app adds them (service key) alongside its emails and the daily job;
-- people read and mark their own. New or reassigned leads tell their owner from the database, so every way a lead
-- gets an owner (website forms, auto-assign, reassigning, the stale-lead sweep, imports) is covered.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 300),
  body text check (body is null or length(body) <= 1000),
  url text check (url is null or url ~ '^/([^/\\]|$)'), -- a page on this site only
  key text unique, -- daily alerts: the same alert is never added twice
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;
alter table public.notifications enable row level security;
drop policy if exists "notifications own" on public.notifications;
create policy "notifications own" on public.notifications for select using (user_id = (select auth.uid()));
drop policy if exists "notifications mark read" on public.notifications;
create policy "notifications mark read" on public.notifications for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify_lead_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) and new.owner_id is distinct from (select auth.uid()) then
    insert into public.notifications (user_id, title, body, url)
    select p.id, 'New lead: ' || left(new.name, 200), nullif(concat_ws(' · ', new.phone, new.course_label), ''),
      case when p.role::text = 'admin' then '/admin/enquiries/' else '/sales/enquiries/' end || new.id
    from public.profiles p where p.id = new.owner_id and p.role::text in ('admin', 'counsellor');
  end if;
  return new;
end $$;
drop trigger if exists enquiries_notify_owner on public.enquiries;
create trigger enquiries_notify_owner after insert or update of owner_id on public.enquiries for each row execute function public.notify_lead_owner();

-- Accounts: an Accounts role (portal /accounts) for the finance team, expenses (bills, vendor and trainer payments,
-- salaries, staff claims) and refunds. People only read here: the app checks each step and writes with the service key.
-- (role::text comparisons, because a new enum value can't be used in the transaction that adds it.)
alter type public.app_role add value if not exists 'accounts';

-- Accounts is part of the team: sees staff profiles and departments like everyone on the team
create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts') and not is_demo);
$$;
drop policy if exists "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts'));

create or replace function public.is_finance() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'accounts') and not is_demo);
$$;
revoke execute on function public.is_finance() from public, anon;
grant execute on function public.is_finance() to authenticated;

-- new Accounts team members land in the Finance department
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
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' when 'hr' then 'HR' when 'accounts' then 'Finance' end;
    end if;
  end if;
  return new;
end $$;

-- Money going out. Recorded by Accounts (paid, or a bill still to pay) or claimed by a team member
-- (submitted → approved → paid, or rejected). Amounts in paise, GST included in amount.
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category text not null check (length(btrim(category)) between 1 and 60),
  payee text check (payee is null or length(payee) <= 120), -- vendor, trainer, landlord…
  description text not null check (length(btrim(description)) between 1 and 300),
  amount integer not null check (amount > 0),
  gst_amount integer not null default 0 check (gst_amount >= 0 and gst_amount <= amount),
  status text not null default 'paid' check (status in ('submitted', 'approved', 'paid', 'rejected')),
  paid_via text check (paid_via in ('cash', 'upi', 'bank', 'card', 'other')),
  reference text check (reference is null or length(reference) <= 120),
  paid_on date,
  bill_path text check (bill_path is null or bill_path ~ '^expenses/[0-9a-f-]{36}/[^/]+$'),
  claimed_by uuid references public.profiles on delete set null, -- a team member's claim (reimbursement)
  created_by uuid references public.profiles on delete set null,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  note text check (note is null or length(note) <= 300), -- why it was rejected
  created_at timestamptz not null default now(),
  check (status <> 'paid' or paid_on is not null)
);
create index if not exists expenses_day_idx on public.expenses (spent_on desc);
create index if not exists expenses_open_idx on public.expenses (status) where status in ('submitted', 'approved');
create index if not exists expenses_claimed_idx on public.expenses (claimed_by) where claimed_by is not null;
alter table public.expenses enable row level security;
drop policy if exists "expenses read" on public.expenses;
create policy "expenses read" on public.expenses for select using (public.is_finance() or claimed_by = (select auth.uid()));
grant select on public.expenses to authenticated;
drop trigger if exists expenses_history on public.expenses;
create trigger expenses_history after insert or update or delete on public.expenses for each row execute function public.log_change();

-- Money back to a student, against one payment: pending (to pay out) → paid, or cancelled.
-- When everything paid on a payment has been refunded, the app marks the payment refunded.
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments on delete restrict,
  amount integer not null check (amount > 0),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  method text check (method in ('razorpay', 'upi', 'bank', 'cash', 'other')),
  reference text check (reference is null or length(reference) <= 120),
  paid_on date,
  requested_by uuid references public.profiles on delete set null,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'paid' or paid_on is not null)
);
create index if not exists refunds_payment_idx on public.refunds (payment_id);
create index if not exists refunds_open_idx on public.refunds (created_at) where status = 'pending';
alter table public.refunds enable row level security;
drop policy if exists "refunds read" on public.refunds;
create policy "refunds read" on public.refunds for select using (public.is_finance());
grant select on public.refunds to authenticated;
drop trigger if exists refunds_history on public.refunds;
create trigger refunds_history after insert or update or delete on public.refunds for each row execute function public.log_change();

-- Bills and claim receipts: private. Anyone on the team uploads (a claim's file goes up before the claim is saved);
-- Accounts reads all, a team member reads the files of their own claims.
insert into storage.buckets (id, name, public, file_size_limit) values ('accounts-files', 'accounts-files', false, 20971520)
on conflict (id) do nothing;
drop policy if exists "accounts files read" on storage.objects;
create policy "accounts files read" on storage.objects for select using (
  bucket_id = 'accounts-files' and (storage.foldername(name))[1] = 'expenses' and (public.is_finance()
    or exists (select 1 from public.expenses e where e.id::text = (storage.foldername(name))[2] and e.claimed_by = (select auth.uid()))));
drop policy if exists "accounts files add" on storage.objects;
create policy "accounts files add" on storage.objects for insert with check (
  bucket_id = 'accounts-files' and (storage.foldername(name))[1] = 'expenses' and public.is_team()
  and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$');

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

-- Assessments: tests for a batch. Online tests are multiple choice, taken in the student portal and marked automatically;
-- offline exams get marks entered by the trainer. Drafts are hidden from students until published.
-- Students never read questions directly (the correct answers live there): the server shows them without answers.
-- Every write goes through a server action that checks who is asking.

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches on delete cascade,
  title text not null check (length(title) between 3 and 160),
  instructions text check (length(instructions) <= 4000),
  mode text not null default 'online' check (mode in ('online', 'offline')),
  max_marks int check (max_marks between 1 and 1000),            -- offline exams; online tests add up their questions
  pass_percent int not null default 40 check (pass_percent between 0 and 100),
  minutes int check (minutes between 1 and 300),                 -- online time limit, optional
  due_on date,                                                   -- online: last day to take it; offline: exam date
  published_at timestamptz,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (mode = 'online' or max_marks is not null)
);
create index if not exists assessments_batch_idx on public.assessments (batch_id, created_at);

create table if not exists public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments on delete cascade,
  sort_order int not null default 0,
  prompt text not null check (length(prompt) between 1 and 2000),
  options text[] not null check (array_length(options, 1) between 2 and 6),
  answer int not null check (answer >= 0 and answer < array_length(options, 1)),
  marks int not null default 1 check (marks between 1 and 20)
);
create index if not exists assessment_questions_idx on public.assessment_questions (assessment_id, sort_order);

-- One result per student per test: an online attempt (started, then submitted) or marks entered by the trainer.
create table if not exists public.assessment_results (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  started_at timestamptz,
  submitted_at timestamptz,
  answers int[],
  score numeric(6, 1) check (score >= 0),
  max_score int check (max_score > 0),
  late boolean not null default false,                           -- submitted after the time limit
  marked_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now(),
  unique (assessment_id, student_id),
  check (score is null or score <= max_score)
);
create index if not exists assessment_results_student_idx on public.assessment_results (student_id);

alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_results enable row level security;
drop policy if exists "assessments read" on public.assessments;
create policy "assessments read" on public.assessments for select using (
  public.is_content_reader() or public.trains_batch(batch_id) or (published_at is not null and public.in_batch(batch_id)));
drop policy if exists "assessment questions read" on public.assessment_questions;
create policy "assessment questions read" on public.assessment_questions for select using (
  public.is_content_reader() or exists (select 1 from public.assessments a where a.id = assessment_id and public.trains_batch(a.batch_id)));
drop policy if exists "assessment results read" on public.assessment_results;
create policy "assessment results read" on public.assessment_results for select using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.assessments a where a.id = assessment_id and public.trains_batch(a.batch_id)));
grant select on public.assessments, public.assessment_questions, public.assessment_results to authenticated;

drop trigger if exists assessments_history on public.assessments;
create trigger assessments_history after insert or update or delete on public.assessments for each row execute function public.log_change();
drop trigger if exists assessment_results_history on public.assessment_results;
create trigger assessment_results_history after insert or update or delete on public.assessment_results for each row execute function public.log_change();

-- Batch moves: a record each time a student is put into, moved between or taken out of a batch,
-- whichever screen did it (student page, batch allocation, cash payment). Filled by a trigger on enrolments.
create table if not exists public.batch_moves (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  from_batch uuid references public.batches on delete set null,
  to_batch uuid references public.batches on delete set null,
  moved_by uuid references public.profiles on delete set null,
  at timestamptz not null default now()
);
create index if not exists batch_moves_student_idx on public.batch_moves (student_id, at);

alter table public.batch_moves enable row level security;
drop policy if exists "batch moves read" on public.batch_moves;
create policy "batch moves read" on public.batch_moves for select using (public.is_admin());
grant select on public.batch_moves to authenticated;

create or replace function public.record_batch_move() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' and new.batch_id is not null) or (tg_op = 'UPDATE' and new.batch_id is distinct from old.batch_id) then
    insert into public.batch_moves (enrolment_id, student_id, from_batch, to_batch, moved_by)
    values (new.id, new.student_id, case when tg_op = 'UPDATE' then old.batch_id end, new.batch_id, auth.uid());
  end if;
  return null;
end $$;

drop trigger if exists enrolments_batch_moves on public.enrolments;
create trigger enrolments_batch_moves after insert or update of batch_id on public.enrolments
  for each row execute function public.record_batch_move();

-- Change history keeps the old and new value of each changed field, so it reads "assigned to Kiran", not "owner_id".
-- Short values only: long text (a blog body, a syllabus) is still listed by name but its values are left out.
alter table public.change_log add column if not exists diff jsonb;
create index if not exists change_log_actor_idx on public.change_log (actor_id, id);

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  who uuid := coalesce(auth.uid(), (r->>'recorded_by')::uuid);
  cols text[];
  d jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}'),
           jsonb_object_agg(k, jsonb_build_array(o->k, n->k)) filter (where length(coalesce(o->>k, '')) <= 200 and length(coalesce(n->>k, '')) <= 200)
      into cols, d from jsonb_object_keys(n) k
      where k not in ('updated_at') and (o->k) is distinct from (n->k);
    if cols = '{}' then return null; end if;
  end if;
  insert into public.change_log (actor_id, actor_name, table_name, row_id, action, label, changed, diff)
  values (who, (select coalesce(nullif(full_name, ''), email) from public.profiles where id = who), tg_table_name,
    coalesce(r->>'id', r->>'slug', r->>'key'), lower(tg_op),
    left(coalesce(r->>'title', r->>'name', r->>'full_name', r->>'code', r->>'key', r->>'slug', r->>'receipt_no'), 120), coalesce(cols, '{}'), d);
  return null;
end $$;

-- Lead record: more pipeline stages, a readable lead number, priority, expected fee, and meetings with a lead.
-- Stages are now New → (Assigned) → Contacted → Interested → Counselling → Follow-up → Payment pending → Converted (enrolled) / Lost (closed).
-- "Assigned" is a new lead that has an owner, so it needs no stage of its own.
-- New enum values can't be used in the same transaction, so nothing below sets them.
alter type public.enquiry_status add value if not exists 'counselling' after 'interested';
alter type public.enquiry_status add value if not exists 'follow_up' after 'counselling';
alter type public.enquiry_status add value if not exists 'payment_pending' after 'follow_up';

-- Lead number: L-1001, L-1002… in the order leads came in. Numbering existing leads isn't a change worth logging.
create sequence if not exists public.enquiries_lead_no_seq;
alter table public.enquiries add column if not exists lead_no bigint;
alter table public.enquiries disable trigger user;
update public.enquiries e set lead_no = x.n
  from (select id, 1000 + row_number() over (order by created_at, id) as n from public.enquiries) x
  where x.id = e.id and e.lead_no is null;
alter table public.enquiries enable trigger user;
select setval('public.enquiries_lead_no_seq', (select coalesce(max(lead_no), 1000) from public.enquiries));
alter table public.enquiries alter column lead_no set default nextval('public.enquiries_lead_no_seq'), alter column lead_no set not null;
alter sequence public.enquiries_lead_no_seq owned by public.enquiries.lead_no;
grant usage on sequence public.enquiries_lead_no_seq to anon, authenticated, service_role;
create unique index if not exists enquiries_lead_no_key on public.enquiries (lead_no);

-- Priority set by the salesperson, and the fee they expect (paise; empty = the course fee).
alter table public.enquiries add column if not exists priority text not null default 'normal' check (priority in ('high', 'normal', 'low'));
alter table public.enquiries add column if not exists expected_amount integer check (expected_amount >= 0);

-- A meeting can be with a lead (counselling, demo, campus visit). It shows on the lead and in My Work.
alter table public.meetings add column if not exists enquiry_id uuid references public.enquiries (id) on delete set null;
create index if not exists meetings_enquiry_idx on public.meetings (enquiry_id) where enquiry_id is not null;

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

-- Publishing approval for courses and blog posts: a content manager sends a draft for approval,
-- an admin approves (it goes live) or sends it back with a note. Only admins can make something live.
alter table public.courses
  add column if not exists review_at timestamptz,                                              -- sent for approval at (null = not waiting)
  add column if not exists review_by uuid references public.profiles (id) on delete set null,  -- who sent it
  add column if not exists review_note text check (char_length(review_note) <= 500);           -- an admin's note when sending it back
alter table public.posts
  add column if not exists review_at timestamptz,
  add column if not exists review_by uuid references public.profiles (id) on delete set null,
  add column if not exists review_note text check (char_length(review_note) <= 500);

-- Turning a draft live needs an admin (or the service role); going live clears the approval request and note.
create or replace function public.guard_publish() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.published and (tg_op = 'INSERT' or not old.published) then
    if (select auth.uid()) is not null and not public.is_admin() then
      raise exception 'Only an admin can publish. Send it for approval instead.' using errcode = '42501';
    end if;
    new.review_at := null; new.review_by := null; new.review_note := null;
  end if;
  return new;
end $$;
drop trigger if exists courses_guard_publish on public.courses;
create trigger courses_guard_publish before insert or update on public.courses for each row execute function public.guard_publish();
drop trigger if exists posts_guard_publish on public.posts;
create trigger posts_guard_publish before insert or update on public.posts for each row execute function public.guard_publish();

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

-- HR, part 2: breaks, requests to HR, staff announcements, hiring and performance reviews.

-- Breaks: the start of the break in progress and the minutes taken so far today. Working hours leave them out.
alter table public.staff_attendance
  add column if not exists break_start timestamptz,
  add column if not exists break_minutes integer not null default 0 check (break_minutes between 0 and 1440);

-- Requests to HR from any team member: fix a day's attendance, a letter, an ID card, an asset or anything else.
-- HR approves a correction (which fixes the day) or marks other requests done, or turns them down with a note.
-- Written by server actions with the service key after checks; recorded_by names who did it in the history.
create table if not exists public.hr_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('correction', 'letter', 'id_card', 'asset', 'other')),
  day date,
  check_in time,
  check_out time,
  details text not null check (char_length(details) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'done', 'rejected')),
  note text check (char_length(note) <= 300),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (kind <> 'correction' or (day is not null and (check_in is not null or check_out is not null))),
  check (check_out is null or check_in is null or check_out >= check_in)
);
create index if not exists hr_requests_open_idx on public.hr_requests (status, created_at);
create index if not exists hr_requests_user_idx on public.hr_requests (user_id, created_at desc);
alter table public.hr_requests enable row level security;
drop policy if exists "hr requests read" on public.hr_requests;
create policy "hr requests read" on public.hr_requests for select using (user_id = (select auth.uid()) or public.is_hr());
drop trigger if exists hr_requests_history on public.hr_requests;
create trigger hr_requests_history after insert or update or delete on public.hr_requests for each row execute function public.log_change();

-- Announcements from HR to the whole team: the students' announcements table gets a 'staff' audience. Students never see those
-- (its read policy shows team members everything and students only their own audiences); HR writes them.
alter table public.announcements drop constraint if exists announcements_audience_check;
alter table public.announcements add constraint announcements_audience_check check (audience in ('students', 'course', 'batch', 'staff'));
drop policy if exists "hr staff announcements" on public.announcements;
create policy "hr staff announcements" on public.announcements for all using (public.is_hr() and audience = 'staff') with check (public.is_hr() and audience = 'staff');

-- Hiring: candidates for a role, their interviews and the offer. HR runs it; interviewers see the candidates they interview
-- and give feedback (through a server action). Resumes and offer letters live under hiring/ in the private staff-files bucket.
create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 1 and 80),
  phone text check (char_length(phone) <= 20),
  email text check (char_length(email) <= 120),
  role text not null check (char_length(role) between 1 and 80),
  source text not null default 'other' check (source in ('website', 'referral', 'linkedin', 'job_portal', 'walk_in', 'other')),
  stage text not null default 'applied' check (stage in ('applied', 'screening', 'interview', 'selected', 'offered', 'joined', 'rejected', 'withdrawn')),
  resume_path text check (resume_path ~ '^hiring/[^/]+$'),
  note text check (char_length(note) <= 1000),
  offer_ctc numeric(12, 2) check (offer_ctc >= 0),
  offer_letter_path text check (offer_letter_path ~ '^hiring/[^/]+$'),
  joining_on date,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists candidates_stage_idx on public.candidates (stage, created_at desc);

create table if not exists public.interviews (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates on delete cascade,
  round text not null check (char_length(round) between 1 and 60),
  at timestamptz not null,
  mode text not null default 'in_person' check (mode in ('in_person', 'phone', 'video')),
  interviewer_id uuid references public.profiles on delete set null,
  result text not null default 'pending' check (result in ('pending', 'pass', 'hold', 'fail')),
  rating smallint check (rating between 1 and 5),
  feedback text check (char_length(feedback) <= 1000),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists interviews_candidate_idx on public.interviews (candidate_id, at);
create index if not exists interviews_interviewer_idx on public.interviews (interviewer_id, at);

alter table public.candidates enable row level security;
alter table public.interviews enable row level security;
drop policy if exists "candidates read" on public.candidates;
create policy "candidates read" on public.candidates for select using (public.is_hr()
  or exists (select 1 from public.interviews i where i.candidate_id = candidates.id and i.interviewer_id = (select auth.uid())));
drop policy if exists "hr candidates" on public.candidates;
create policy "hr candidates" on public.candidates for all using (public.is_hr()) with check (public.is_hr());
drop policy if exists "interviews read" on public.interviews;
create policy "interviews read" on public.interviews for select using (public.is_hr() or interviewer_id = (select auth.uid()));
drop policy if exists "hr interviews" on public.interviews;
create policy "hr interviews" on public.interviews for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists candidates_history on public.candidates;
create trigger candidates_history after insert or update or delete on public.candidates for each row execute function public.log_change();
drop trigger if exists interviews_history on public.interviews;
create trigger interviews_history after insert or update or delete on public.interviews for each row execute function public.log_change();

drop policy if exists "hiring files read" on storage.objects;
create policy "hiring files read" on storage.objects for select using (bucket_id = 'staff-files' and (storage.foldername(name))[1] = 'hiring' and public.is_hr());
drop policy if exists "hiring files add" on storage.objects;
create policy "hiring files add" on storage.objects for insert with check (bucket_id = 'staff-files' and (storage.foldername(name))[1] = 'hiring' and public.is_hr());

-- HR posts the jobs on the website's Careers page (the jobs and careers sections of website content only).
drop policy if exists "hr job postings" on public.site_content;
create policy "hr job postings" on public.site_content for all using (public.is_hr() and key in ('jobs', 'careers')) with check (public.is_hr() and key in ('jobs', 'careers'));

-- Performance reviews: HR starts one for a period with the goals (KPIs) to judge it by; the employee writes a self-assessment,
-- then their reporting manager (or HR, for people who report to Admin) rates them and writes feedback.
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  period text not null check (char_length(period) between 1 and 60),
  due_on date not null,
  goals text check (char_length(goals) <= 2000),
  reviewer_id uuid references public.profiles on delete set null,
  status text not null default 'self' check (status in ('self', 'manager', 'done')),
  self_rating smallint check (self_rating between 1 and 5),
  self_note text check (char_length(self_note) <= 2000),
  self_at timestamptz,
  manager_rating smallint check (manager_rating between 1 and 5),
  manager_note text check (char_length(manager_note) <= 2000),
  manager_at timestamptz,
  manager_by uuid references public.profiles on delete set null,
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, period)
);
create index if not exists reviews_status_idx on public.reviews (status, due_on);
alter table public.reviews enable row level security;
drop policy if exists "reviews read" on public.reviews;
create policy "reviews read" on public.reviews for select using (user_id = (select auth.uid()) or reviewer_id = (select auth.uid()) or public.is_hr());
drop policy if exists "hr reviews" on public.reviews;
create policy "hr reviews" on public.reviews for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists reviews_history on public.reviews;
create trigger reviews_history after insert or update or delete on public.reviews for each row execute function public.log_change();

-- Improvement plans: what has to get better, by when, and how it ended. HR writes them; the employee sees their own.
create table if not exists public.improvement_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  reason text not null check (char_length(reason) between 1 and 1000),
  goals text not null check (char_length(goals) between 1 and 2000),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  status text not null default 'open' check (status in ('open', 'passed', 'extended', 'closed')),
  outcome text check (char_length(outcome) <= 1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.improvement_plans enable row level security;
drop policy if exists "plans read" on public.improvement_plans;
create policy "plans read" on public.improvement_plans for select using (user_id = (select auth.uid()) or public.is_hr());
drop policy if exists "hr plans" on public.improvement_plans;
create policy "hr plans" on public.improvement_plans for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists improvement_plans_history on public.improvement_plans;
create trigger improvement_plans_history after insert or update or delete on public.improvement_plans for each row execute function public.log_change();

-- Recognition: a shout-out from HR ("Star performer, December"). The whole team can see them.
create table if not exists public.recognitions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  note text check (char_length(note) <= 300),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.recognitions enable row level security;
drop policy if exists "team recognitions read" on public.recognitions;
create policy "team recognitions read" on public.recognitions for select using (public.is_team());
drop policy if exists "hr recognitions" on public.recognitions;
create policy "hr recognitions" on public.recognitions for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists recognitions_history on public.recognitions;
create trigger recognitions_history after insert or update or delete on public.recognitions for each row execute function public.log_change();

-- HR, part 3: salary structures, payroll and payslips, offboarding, and checking in at the office.
-- Money is in paise, like the rest of the app.

-- Salary structure: monthly pay from a date. A new row from a later date is a raise; the old rows are the salary history.
-- pf / esi / pt say whether those deductions apply; tds is the monthly income tax HR deducts.
create table if not exists public.salary_structures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  effective_from date not null,
  basic integer not null check (basic >= 0),
  hra integer not null default 0 check (hra >= 0),
  special integer not null default 0 check (special >= 0),
  pf boolean not null default true,
  esi boolean not null default true,
  pt boolean not null default true,
  tds integer not null default 0 check (tds >= 0),
  note text check (char_length(note) <= 200),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, effective_from)
);
alter table public.salary_structures enable row level security;
drop policy if exists "salary read" on public.salary_structures;
create policy "salary read" on public.salary_structures for select using (user_id = (select auth.uid()) or public.is_hr() or public.is_finance());
drop policy if exists "hr salary" on public.salary_structures;
create policy "hr salary" on public.salary_structures for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists salary_structures_history on public.salary_structures;
create trigger salary_structures_history after insert or update or delete on public.salary_structures for each row execute function public.log_change();

-- Payroll: one run a month. Draft (HR prepares and adjusts) → final (payslips fixed and shown to staff) → paid.
create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  month date not null unique check (extract(day from month) = 1),
  status text not null default 'draft' check (status in ('draft', 'final', 'paid')),
  finalised_at timestamptz,
  finalised_by uuid references public.profiles on delete set null,
  paid_on date,
  paid_by uuid references public.profiles on delete set null,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
-- One payslip per person per run: pay for the days paid (days in the month less loss-of-pay days), the sales incentive and any
-- bonus, less PF, ESI, professional tax, TDS and any other deduction (an advance recovered, say). Expense claims stay with Accounts.
create table if not exists public.payslips (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.payroll_runs on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  month date not null,
  days smallint not null check (days between 28 and 31),
  lop numeric(4, 1) not null default 0 check (lop >= 0 and lop <= 31),
  basic integer not null default 0, hra integer not null default 0, special integer not null default 0,
  incentive integer not null default 0 check (incentive >= 0), bonus integer not null default 0 check (bonus >= 0),
  pf integer not null default 0, esi integer not null default 0, pt integer not null default 0, tds integer not null default 0,
  other_deduction integer not null default 0 check (other_deduction >= 0),
  gross integer not null default 0, net integer not null default 0,
  employer_pf integer not null default 0, employer_esi integer not null default 0,
  note text check (char_length(note) <= 200),
  unique (run_id, user_id)
);
create index if not exists payslips_user_idx on public.payslips (user_id, month desc);
alter table public.payroll_runs enable row level security;
alter table public.payslips enable row level security;
drop policy if exists "payroll read" on public.payroll_runs;
-- team members see which months are final (only the month and status matter to them), so their own payslips show
create policy "payroll read" on public.payroll_runs for select using (public.is_hr() or public.is_finance() or (status in ('final', 'paid') and public.is_team()));
drop policy if exists "hr payroll" on public.payroll_runs;
create policy "hr payroll" on public.payroll_runs for all using (public.is_hr()) with check (public.is_hr());
-- Staff see their own payslips once the run is final
drop policy if exists "payslips read" on public.payslips;
create policy "payslips read" on public.payslips for select using (public.is_hr() or public.is_finance()
  or (user_id = (select auth.uid()) and exists (select 1 from public.payroll_runs r where r.id = payslips.run_id and r.status in ('final', 'paid'))));
drop policy if exists "hr payslips" on public.payslips;
create policy "hr payslips" on public.payslips for all using (public.is_hr()) with check (public.is_hr());
drop trigger if exists payroll_runs_history on public.payroll_runs;
create trigger payroll_runs_history after insert or update or delete on public.payroll_runs for each row execute function public.log_change();

-- Offboarding: a resignation, HR's acceptance with the last working day, the handover, returning assets, removing access,
-- the final settlement and an exit interview. Written by server actions after checks; recorded_by names who did it.
create table if not exists public.resignations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  reason text not null check (char_length(reason) between 1 and 1000),
  last_day_asked date not null,
  status text not null default 'submitted' check (status in ('submitted', 'accepted', 'withdrawn', 'done')),
  last_day date,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  note text check (char_length(note) <= 300),
  handover_to uuid references public.profiles on delete set null,
  handover_notes text check (char_length(handover_notes) <= 3000),
  handover_done boolean not null default false,
  assets text check (char_length(assets) <= 500),
  assets_returned boolean not null default false,
  access_removed boolean not null default false,
  settlement_amount integer check (settlement_amount >= 0),
  settlement_note text check (char_length(settlement_note) <= 300),
  settled_on date,
  exit_rating smallint check (exit_rating between 1 and 5),
  exit_feedback text check (char_length(exit_feedback) <= 2000),
  exit_at timestamptz,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists resignations_one_open on public.resignations (user_id) where status in ('submitted', 'accepted');
alter table public.resignations enable row level security;
drop policy if exists "resignations read" on public.resignations;
create policy "resignations read" on public.resignations for select using (user_id = (select auth.uid()) or public.is_hr());
drop trigger if exists resignations_history on public.resignations;
create trigger resignations_history after insert or update or delete on public.resignations for each row execute function public.log_change();

-- Checking in at the office: where the phone was when they checked in, and how far that was from the office (HR sets the office
-- location and radius in HR settings). Work-from-home check-ins can be anywhere.
alter table public.staff_attendance
  add column if not exists check_in_lat numeric(9, 6) check (check_in_lat between -90 and 90),
  add column if not exists check_in_lng numeric(9, 6) check (check_in_lng between -180 and 180),
  add column if not exists check_in_distance integer check (check_in_distance >= 0);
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
-- Trainers, accounts and activity: trainer attendance (a class is started, which is the trainer's check-in, or cancelled with a
-- reason), questions from students to their batch's trainer, the academic team told about new enrolments, payment
-- reconciliation, vendors, and trainer pay from the classes held. People only read here: the app checks each step and writes
-- with the service key (class changes go through the trainer's own session); recorded_by names who did it in the history.

-- 1) Trainer attendance. started_at = when the trainer pressed Start class; a cancelled class keeps its row for the record.
alter table public.class_sessions
  add column if not exists started_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text check (char_length(cancel_reason) <= 300);

-- 2) Students ask their batch's trainer: a support ticket with the batch on it. Its trainer reads and answers it; admins see all.
alter table public.tickets add column if not exists batch_id uuid references public.batches on delete set null;
create index if not exists tickets_batch_idx on public.tickets (batch_id, updated_at desc) where batch_id is not null;
drop policy if exists "tickets read" on public.tickets;
create policy "tickets read" on public.tickets for select using (student_id = (select auth.uid()) or public.is_admin()
  or (batch_id is not null and public.trains_batch(batch_id)));
drop policy if exists "ticket messages read" on public.ticket_messages;
create policy "ticket messages read" on public.ticket_messages for select using (
  exists (select 1 from public.tickets t where t.id = ticket_messages.ticket_id
    and (t.student_id = (select auth.uid()) or public.is_admin() or (t.batch_id is not null and public.trains_batch(t.batch_id)))));

-- 3) Every new enrolment tells the academic team: the Academics department's head, or the admins when no head is set.
create or replace function public.tell_academics_enrolment() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  who text;
  course text;
  batch text;
  head uuid;
begin
  if new.status <> 'active' then return null; end if;
  select coalesce(nullif(full_name, ''), email, 'A student') into who from public.profiles where id = new.student_id;
  select title into course from public.courses where id = new.course_id;
  select name into batch from public.batches where id = new.batch_id;
  select d.head_id into head from public.departments d join public.profiles h on h.id = d.head_id
    where d.name = 'Academics' and h.role::text <> 'student' and not h.is_demo limit 1;
  insert into public.notifications (user_id, title, body, url, key)
  select p.id, left('New student: ' || who || ' in ' || coalesce(course, 'a course'), 300),
    case when batch is null then 'No batch yet: put them in one.' else 'In the batch ' || batch || '.' end,
    case p.role::text when 'admin' then '/admin/students/' || new.student_id when 'trainer' then '/trainer' end,
    'enrolment:' || new.id || ':' || p.id
  from public.profiles p
  where not p.is_demo and (p.id = head or (head is null and p.role::text = 'admin'))
  on conflict (key) do nothing;
  return null;
end $$;
drop trigger if exists enrolments_tell_academics on public.enrolments;
create trigger enrolments_tell_academics after insert on public.enrolments for each row execute function public.tell_academics_enrolment();

-- 4) Payment reconciliation: a payment matched with the bank statement (or the Razorpay settlement), on a date, with the line.
create table if not exists public.payment_matches (
  payment_id uuid primary key references public.payments on delete cascade,
  matched_on date not null,
  bank_ref text check (char_length(bank_ref) <= 200),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.payment_matches enable row level security;
drop policy if exists "payment matches read" on public.payment_matches;
create policy "payment matches read" on public.payment_matches for select using (public.is_finance());
drop trigger if exists payment_matches_history on public.payment_matches;
create trigger payment_matches_history after insert or update or delete on public.payment_matches for each row execute function public.log_change();

-- 5) Vendors we pay, with what Accounts needs to pay them; an expense can name its vendor.
create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind text check (char_length(kind) <= 60),
  gstin text check (gstin ~ '^[0-9A-Z]{15}$'),
  phone text check (char_length(phone) <= 20),
  email text check (char_length(email) <= 120),
  pay_to text check (char_length(pay_to) <= 300),
  notes text check (char_length(notes) <= 1000),
  active boolean not null default true,
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists vendors_name_key on public.vendors (lower(btrim(name)));
alter table public.vendors enable row level security;
drop policy if exists "vendors read" on public.vendors;
create policy "vendors read" on public.vendors for select using (public.is_finance());
drop trigger if exists vendors_history on public.vendors;
create trigger vendors_history after insert or update or delete on public.vendors for each row execute function public.log_change();
alter table public.expenses add column if not exists vendor_id uuid references public.vendors on delete set null;
create index if not exists expenses_vendor_idx on public.expenses (vendor_id) where vendor_id is not null;

-- 6) Trainer pay: an hourly rate per batch (paise; none = not paid by the class), and each month's payment to a trainer,
-- recorded as one Trainer payments expense (deleting that expense takes the payment back).
create table if not exists public.trainer_rates (
  batch_id uuid primary key references public.batches on delete cascade,
  rate integer not null check (rate > 0),
  recorded_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.trainer_rates enable row level security;
drop policy if exists "trainer rates read" on public.trainer_rates;
create policy "trainer rates read" on public.trainer_rates for select using (public.is_finance() or public.trains_batch(batch_id));
drop trigger if exists trainer_rates_history on public.trainer_rates;
create trigger trainer_rates_history after insert or update or delete on public.trainer_rates for each row execute function public.log_change();

create table if not exists public.trainer_payouts (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  classes integer not null default 0 check (classes >= 0),
  minutes integer not null default 0 check (minutes >= 0),
  amount integer not null check (amount > 0),
  expense_id uuid references public.expenses on delete cascade,
  paid_on date not null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (trainer_id, month)
);
alter table public.trainer_payouts enable row level security;
drop policy if exists "trainer payouts read" on public.trainer_payouts;
create policy "trainer payouts read" on public.trainer_payouts for select using (public.is_finance() or trainer_id = (select auth.uid()));
drop trigger if exists trainer_payouts_history on public.trainer_payouts;
create trigger trainer_payouts_history after insert or update or delete on public.trainer_payouts for each row execute function public.log_change();

-- Operations: an Operations team role (portal /operations), purchase requests (anyone asks, Operations approves, Accounts buys and
-- records the expense), an internal issue desk (IT, facilities, equipment; Operations assigns and resolves), and a document
-- center (policies, forms and templates for the whole team or one department; Placements keeps each company's documents).
-- People only read here: the app checks each step and writes with the service key; recorded_by names who did it in the history.
-- (role::text comparisons, because a new enum value can't be used in the transaction that adds it.)
alter type public.app_role add value if not exists 'operations';

create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts', 'placement', 'operations') and not is_demo);
$$;
drop policy if exists "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts', 'placement', 'operations'));

create or replace function public.is_ops() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'operations') and not is_demo);
$$;
revoke execute on function public.is_ops() from public, anon;
grant execute on function public.is_ops() to authenticated;

-- new Operations team members land in the Operations department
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
        when 'accounts' then 'Finance' when 'placement' then 'Placements' when 'operations' then 'Operations' end;
    end if;
  end if;
  return new;
end $$;

-- Purchase requests. Bought = an expense is linked (deleting that expense puts it back to "approved, to buy").
create table if not exists public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles on delete cascade,
  department_id uuid references public.departments on delete set null,
  item text not null check (char_length(btrim(item)) between 1 and 200),
  details text check (char_length(details) <= 2000),
  quantity integer not null default 1 check (quantity between 1 and 10000),
  estimate integer not null check (estimate > 0),
  vendor_id uuid references public.vendors on delete set null,
  needed_by date,
  quote_path text check (char_length(quote_path) <= 300),
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 500),
  expense_id uuid references public.expenses on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists purchase_requests_status_idx on public.purchase_requests (status, created_at desc);
create index if not exists purchase_requests_by_idx on public.purchase_requests (requested_by, created_at desc);
alter table public.purchase_requests enable row level security;
drop policy if exists "purchase requests read" on public.purchase_requests;
create policy "purchase requests read" on public.purchase_requests for select using (requested_by = (select auth.uid()) or public.is_ops() or public.is_finance());
drop trigger if exists purchase_requests_history on public.purchase_requests;
create trigger purchase_requests_history after insert or update or delete on public.purchase_requests for each row execute function public.log_change();

-- Issues: anyone on the team reports one; Operations (or the person it's given to) works on it and resolves it.
create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  raised_by uuid not null references public.profiles on delete cascade,
  area text not null check (area in ('it', 'facilities', 'equipment', 'supplies', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  details text check (char_length(details) <= 2000),
  place text check (char_length(place) <= 120),
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  status text not null default 'open' check (status in ('open', 'doing', 'resolved')),
  assignee_id uuid references public.profiles on delete set null,
  resolution text check (char_length(resolution) <= 1000),
  resolved_at timestamptz,
  photo_path text check (char_length(photo_path) <= 300),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists issues_status_idx on public.issues (status, created_at desc);
alter table public.issues enable row level security;
drop policy if exists "issues read" on public.issues;
create policy "issues read" on public.issues for select using (raised_by = (select auth.uid()) or assignee_id = (select auth.uid()) or public.is_ops());
drop trigger if exists issues_history on public.issues;
create trigger issues_history after insert or update or delete on public.issues for each row execute function public.log_change();

-- Documents: for the whole team (no department), one department, or one company (Placements only).
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text check (char_length(description) <= 500),
  category text not null check (category in ('policy', 'form', 'template', 'guide', 'company', 'other')),
  department_id uuid references public.departments on delete cascade,
  company_id uuid references public.companies on delete cascade,
  path text not null check (char_length(path) <= 300),
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (department_id is null or company_id is null)
);
create index if not exists documents_company_idx on public.documents (company_id) where company_id is not null;
alter table public.documents enable row level security;
drop policy if exists "documents read" on public.documents;
create policy "documents read" on public.documents for select using (
  (company_id is null and public.is_team() and (department_id is null or public.is_ops() or public.is_hr()
    or department_id = (select p.department_id from public.profiles p where p.id = (select auth.uid()))))
  or (company_id is not null and public.is_placement()));
drop trigger if exists documents_history on public.documents;
create trigger documents_history after insert or update or delete on public.documents for each row execute function public.log_change();

-- Files go in the private work-files bucket: docs/<document id>/… (added by admins, HR, Operations and Placements),
-- purchases/<request id>/… and issues/<issue id>/… (anyone on the team). The app opens them with short signed links after its own checks.
drop policy if exists "work files docs add" on storage.objects;
create policy "work files docs add" on storage.objects for insert with check (
  bucket_id = 'work-files' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' and (
    ((storage.foldername(name))[1] = 'docs' and exists (select 1 from public.profiles where id = (select auth.uid())
      and role::text in ('admin', 'hr', 'operations', 'placement') and not is_demo))
    or ((storage.foldername(name))[1] in ('purchases', 'issues') and public.is_team())));

-- Accounts: invoices to customers who aren't students (companies, colleges): GST tax invoices numbered per financial year
-- (ARKA/26-27/0001), CGST + SGST inside our state or IGST outside it; paid ones count as money in. Numbers are never reused:
-- a wrong invoice is cancelled with a reason. Incentives Accounts pays out link their expense, so deleting that expense undoes
-- the payout. New joiners: a candidate links the account HR made for them. Department heads may add documents for their department.
-- People only read here: the app checks each step and writes with the service key; recorded_by names who did it in the history.
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  fy integer not null check (fy between 2020 and 2100),
  number integer not null check (number > 0),
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 160),
  customer_gstin text check (customer_gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  customer_address text check (char_length(customer_address) <= 400),
  customer_state text not null check (customer_state ~ '^[0-9]{2}$'),
  customer_email text check (char_length(customer_email) <= 200),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  gst_rate integer not null default 18 check (gst_rate in (0, 5, 12, 18, 28)),
  taxable integer not null check (taxable > 0),
  cgst integer not null default 0 check (cgst >= 0),
  sgst integer not null default 0 check (sgst >= 0),
  igst integer not null default 0 check (igst >= 0),
  total integer not null,
  invoice_date date not null,
  due_date date,
  notes text check (char_length(notes) <= 1000),
  status text not null default 'issued' check (status in ('issued', 'paid', 'cancelled')),
  paid_on date,
  paid_via text check (paid_via in ('cash', 'upi', 'bank', 'card', 'other')),
  reference text check (char_length(reference) <= 120),
  cancel_reason text check (char_length(cancel_reason) <= 300),
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (fy, number),
  check (total = taxable + cgst + sgst + igst),
  check (due_date is null or due_date >= invoice_date),
  check (status <> 'paid' or (paid_on is not null and paid_via is not null)),
  check (status <> 'cancelled' or cancel_reason is not null)
);
create index if not exists invoices_date_idx on public.invoices (invoice_date desc);
create index if not exists invoices_paid_idx on public.invoices (paid_on) where status = 'paid';
alter table public.invoices enable row level security;
drop policy if exists "invoices read" on public.invoices;
create policy "invoices read" on public.invoices for select using (public.is_finance());
drop trigger if exists invoices_history on public.invoices;
create trigger invoices_history after insert or update or delete on public.invoices for each row execute function public.log_change();

-- An incentive Accounts pays out is one expense; deleting the expense removes the payout (it's back to "to pay").
alter table public.incentive_payouts add column if not exists expense_id uuid references public.expenses on delete cascade;

-- The account HR made for a candidate who joined.
alter table public.candidates add column if not exists profile_id uuid references public.profiles on delete set null;

-- Files for documents: admins, HR, Operations and Placements, and now department heads (for their own department, checked by the app).
drop policy if exists "work files docs add" on storage.objects;
create policy "work files docs add" on storage.objects for insert with check (
  bucket_id = 'work-files' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' and (
    ((storage.foldername(name))[1] = 'docs' and (
      exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'hr', 'operations', 'placement') and not is_demo)
      or exists (select 1 from public.departments where head_id = (select auth.uid()))))
    or ((storage.foldername(name))[1] in ('purchases', 'issues') and public.is_team())));

-- Personal settings: each person chooses which emails they get. Bells always arrive; these only stop the email copy.
-- email_alerts: emails for alerts (approvals, tasks, requests…) · daily_email: the morning summary emails · class_reminders: "class today" emails.
-- Account emails (welcome, receipts, payslips, fee reminders) always go. Offers and news use the existing email_optouts list.
alter table public.profiles add column if not exists email_alerts boolean not null default true;
alter table public.profiles add column if not exists daily_email boolean not null default true;
alter table public.profiles add column if not exists class_reminders boolean not null default true;

-- Only the person (or an admin) changes their own email choices; HR can edit employee details but not these.
create or replace function public.guard_profile_role()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to then
      raise exception 'Only admins can change roles';
    end if;
    if not public.is_hr() and (new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status) then
      raise exception 'Only admins and HR can change employee details';
    end if;
    if (select auth.uid()) <> old.id and (new.full_name is distinct from old.full_name or new.phone is distinct from old.phone or new.on_leave is distinct from old.on_leave
      or new.email_alerts is distinct from old.email_alerts or new.daily_email is distinct from old.daily_email or new.class_reminders is distinct from old.class_reminders) then
      raise exception 'Only admins can change someone else''s profile';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $function$;

-- Admin → Rules can switch off "New enrolment → Academics head" (admin_settings key 'automation', enrolment.on = false).
create or replace function public.tell_academics_enrolment() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  who text;
  course text;
  batch text;
  head uuid;
begin
  if new.status <> 'active' then return null; end if;
  if exists (select 1 from public.admin_settings where key = 'automation' and value #>> '{enrolment,on}' = 'false') then return null; end if;
  select coalesce(nullif(full_name, ''), email, 'A student') into who from public.profiles where id = new.student_id;
  select title into course from public.courses where id = new.course_id;
  select name into batch from public.batches where id = new.batch_id;
  select d.head_id into head from public.departments d join public.profiles h on h.id = d.head_id
    where d.name = 'Academics' and h.role::text <> 'student' and not h.is_demo limit 1;
  insert into public.notifications (user_id, title, body, url, key)
  select p.id, left('New student: ' || who || ' in ' || coalesce(course, 'a course'), 300),
    case when batch is null then 'No batch yet: put them in one.' else 'In the batch ' || batch || '.' end,
    case p.role::text when 'admin' then '/admin/students/' || new.student_id when 'trainer' then '/trainer' end,
    'enrolment:' || new.id || ':' || p.id
  from public.profiles p
  where not p.is_demo and (p.id = head or (head is null and p.role::text = 'admin'))
  on conflict (key) do nothing;
  return null;
end $$;

-- More than one role: a person keeps one main role (the portal they land in) and admins can give them extra areas.
-- Sales (counsellor) and admin stay main roles only: the sales hierarchy and lead rules depend on them.
-- Extras count only while the main role is a team role, so a removed person (role 'student') loses them too.
alter table public.profiles add column if not exists extra_roles text[] not null default '{}';
alter table public.profiles drop constraint if exists profiles_extra_roles_check;
alter table public.profiles add constraint profiles_extra_roles_check
  check (extra_roles <@ array['manager', 'trainer', 'hr', 'accounts', 'placement', 'operations']::text[]);

create or replace function public.is_hr() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'hr') or (role::text <> 'student' and 'hr' = any(extra_roles))));
$$;
create or replace function public.is_finance() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'accounts') or (role::text <> 'student' and 'accounts' = any(extra_roles))));
$$;
create or replace function public.is_placement() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'placement') or (role::text <> 'student' and 'placement' = any(extra_roles))));
$$;
create or replace function public.is_ops() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'operations') or (role::text <> 'student' and 'operations' = any(extra_roles))));
$$;
create or replace function public.is_editor() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'manager') or (role::text <> 'student' and 'manager' = any(extra_roles))));
$$;
create or replace function public.is_content_reader() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid())
    and (role::text in ('admin', 'manager') or (role::text <> 'student' and 'manager' = any(extra_roles))));
$$;

-- Company documents: HR, Operations and Placements (main role or extra area), and department heads for their department.
drop policy if exists "work files docs add" on storage.objects;
create policy "work files docs add" on storage.objects for insert to public with check (
  bucket_id = 'work-files' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' and (
    ((storage.foldername(name))[1] = 'docs' and (public.is_hr() or public.is_ops() or public.is_placement()
      or exists (select 1 from public.departments where head_id = (select auth.uid()))))
    or ((storage.foldername(name))[1] = any (array['purchases', 'issues']) and public.is_team())
  )
);

-- Only admins change roles, now including extra areas.
create or replace function public.guard_profile_role()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to or new.extra_roles is distinct from old.extra_roles then
      raise exception 'Only admins can change roles';
    end if;
    if not public.is_hr() and (new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status) then
      raise exception 'Only admins and HR can change employee details';
    end if;
    if (select auth.uid()) <> old.id and (new.full_name is distinct from old.full_name or new.phone is distinct from old.phone or new.on_leave is distinct from old.on_leave
      or new.email_alerts is distinct from old.email_alerts or new.daily_email is distinct from old.daily_email or new.class_reminders is distinct from old.class_reminders) then
      raise exception 'Only admins can change someone else''s profile';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $function$;

-- Who opened someone else's salary, payslip, payroll month, ID documents or a vendor's bank details, and when.
-- Written only by the server (service key) at the moment of opening; never changed or deleted; admins read it.
create table if not exists public.sensitive_views (
  id bigint generated always as identity primary key,
  viewer_id uuid references public.profiles(id) on delete set null,
  subject_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('salary', 'payslip', 'payroll', 'payroll_export', 'staff_document', 'student_document', 'vendor_bank')),
  ref text,
  at timestamptz not null default now()
);
create index if not exists sensitive_views_subject on public.sensitive_views (subject_id, at desc);
create index if not exists sensitive_views_at on public.sensitive_views (at desc);
create index if not exists sensitive_views_viewer on public.sensitive_views (viewer_id);
alter table public.sensitive_views enable row level security;
drop policy if exists "sensitive views admins read" on public.sensitive_views;
create policy "sensitive views admins read" on public.sensitive_views for select to authenticated using (public.is_admin());
revoke insert, update, delete on public.sensitive_views from anon, authenticated;

-- Lessons a student has watched: a course video (its course_resources id) or a class recording ('s-' + class session id).
-- Students tick their own; their trainers and admins can read them.
create table if not exists public.lessons_watched (
  student_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lesson text not null check (lesson ~ '^(s-)?[0-9a-f-]{36}$'),
  at timestamptz not null default now(),
  primary key (student_id, lesson)
);
create index if not exists lessons_watched_course on public.lessons_watched (course_id, student_id);
alter table public.lessons_watched enable row level security;
drop policy if exists "lessons watched read" on public.lessons_watched;
create policy "lessons watched read" on public.lessons_watched for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.enrolments e where e.student_id = lessons_watched.student_id and e.course_id = lessons_watched.course_id and public.trains_batch(e.batch_id)));
drop policy if exists "lessons watched own add" on public.lessons_watched;
create policy "lessons watched own add" on public.lessons_watched for insert to authenticated with check (student_id = (select auth.uid()));
drop policy if exists "lessons watched own remove" on public.lessons_watched;
create policy "lessons watched own remove" on public.lessons_watched for delete to authenticated using (student_id = (select auth.uid()));

-- A student's state (GST state code, e.g. 36 Telangana), for the place of supply on their tax invoice.
alter table public.profiles add column if not exists state_code text;
alter table public.profiles drop constraint if exists profiles_state_code_check;
alter table public.profiles add constraint profiles_state_code_check check (state_code is null or state_code ~ '^[0-9]{2}$');

-- Each payment keeps the student's state from when it was made, so an invoice never changes afterwards.
-- Empty = not known, which bills as our own state (CGST + SGST), as before.
alter table public.payments add column if not exists supply_state text;
alter table public.payments drop constraint if exists payments_supply_state_check;
alter table public.payments add constraint payments_supply_state_check check (supply_state is null or supply_state ~ '^[0-9]{2}$');
create or replace function public.payment_supply_state() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.supply_state is null then
    select p.state_code into new.supply_state from public.profiles p where p.id = new.student_id;
  end if;
  return new;
end $$;
drop trigger if exists payments_supply_state on public.payments;
create trigger payments_supply_state before insert on public.payments for each row execute function public.payment_supply_state();

-- Student LMS, round 1: modules, resuming lessons and learning time, notes and bookmarks,
-- files on assignments with an "Under review" status, and tests with explanations and retakes.

-- Modules: a lesson belongs to a module (usually one of the course's syllabus modules). Lessons with none are listed as "Lessons".
alter table public.course_resources add column if not exists module text check (char_length(module) <= 120);

-- Where a student is in each lesson: the second to resume from, time spent on it, when they were last on it, and whether it's bookmarked.
-- Written only by the server (the lesson player reports every minute); read by the student, their trainer and admins.
create table if not exists public.lesson_progress (
  student_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete cascade,
  lesson text not null check (lesson ~ '^(s-)?[0-9a-f-]{36}$'),
  position int not null default 0 check (position between 0 and 86400),
  seconds int not null default 0 check (seconds >= 0),
  bookmarked boolean not null default false,
  at timestamptz not null default now(),
  primary key (student_id, lesson)
);
create index if not exists lesson_progress_recent on public.lesson_progress (student_id, at desc);
alter table public.lesson_progress enable row level security;
drop policy if exists "lesson progress read" on public.lesson_progress;
create policy "lesson progress read" on public.lesson_progress for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.enrolments e where e.student_id = lesson_progress.student_id and e.course_id = lesson_progress.course_id and public.trains_batch(e.batch_id)));
revoke insert, update, delete on public.lesson_progress from anon, authenticated;
grant select on public.lesson_progress to authenticated;

-- Time spent learning each day (India time): learning hours, weekly activity and streaks. Written only by the server.
create table if not exists public.learning_days (
  student_id uuid not null references public.profiles on delete cascade,
  day date not null,
  seconds int not null default 0 check (seconds between 0 and 86400),
  primary key (student_id, day)
);
alter table public.learning_days enable row level security;
drop policy if exists "learning days read" on public.learning_days;
create policy "learning days read" on public.learning_days for select to authenticated using (student_id = (select auth.uid()) or public.is_admin());
revoke insert, update, delete on public.learning_days from anon, authenticated;
grant select on public.learning_days to authenticated;

-- A student's own notes on a lesson, optionally at a second in the video. Private to them.
create table if not exists public.lesson_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete cascade,
  lesson text not null check (lesson ~ '^(s-)?[0-9a-f-]{36}$'),
  body text not null check (char_length(body) between 1 and 2000),
  at_second int check (at_second between 0 and 86400),
  created_at timestamptz not null default now()
);
create index if not exists lesson_notes_student on public.lesson_notes (student_id, course_id, created_at);
alter table public.lesson_notes enable row level security;
drop policy if exists "lesson notes own read" on public.lesson_notes;
create policy "lesson notes own read" on public.lesson_notes for select to authenticated using (student_id = (select auth.uid()));
drop policy if exists "lesson notes own add" on public.lesson_notes;
create policy "lesson notes own add" on public.lesson_notes for insert to authenticated with check (student_id = (select auth.uid()) and public.is_enrolled(course_id));
drop policy if exists "lesson notes own remove" on public.lesson_notes;
create policy "lesson notes own remove" on public.lesson_notes for delete to authenticated using (student_id = (select auth.uid()));
revoke update on public.lesson_notes from anon, authenticated;
grant select, insert, delete on public.lesson_notes to authenticated;

-- Assignments: a file or image as well as, or instead of, a link; and "Under review".
alter table public.submissions alter column url drop not null;
alter table public.submissions add column if not exists file_path text check (char_length(file_path) <= 300);
alter table public.submissions drop constraint if exists submissions_work;
alter table public.submissions add constraint submissions_work check (url is not null or file_path is not null);
alter table public.submissions drop constraint if exists submissions_status_check;
alter table public.submissions add constraint submissions_status_check check (status in ('submitted', 'reviewing', 'approved', 'changes'));

-- Their files, private: <student id>/<assignment id>/<file>. The student adds to their own folder for an assignment in their batch;
-- they, the batch's trainer and admins can open them.
insert into storage.buckets (id, name, public, file_size_limit) values ('submission-files', 'submission-files', false, 10485760)
on conflict (id) do nothing;
drop policy if exists "submission files add" on storage.objects;
create policy "submission files add" on storage.objects for insert to authenticated with check (
  bucket_id = 'submission-files' and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (select 1 from public.assignments a where a.id::text = (storage.foldername(name))[2] and public.in_batch(a.batch_id)));
drop policy if exists "submission files read" on storage.objects;
create policy "submission files read" on storage.objects for select to authenticated using (
  bucket_id = 'submission-files' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin()
    or exists (select 1 from public.assignments a where a.id::text = (storage.foldername(name))[2] and public.trains_batch(a.batch_id))));

-- Tests: an explanation for each answer, and up to 5 attempts. The best attempt stays in assessment_results (so every report
-- keeps working); the others are kept in assessment_attempts. retake_started_at is the clock of a retake in progress.
alter table public.assessment_questions add column if not exists explanation text check (char_length(explanation) <= 2000);
alter table public.assessments add column if not exists attempts int not null default 1 check (attempts between 1 and 5);
alter table public.assessment_results add column if not exists retake_started_at timestamptz;
create table if not exists public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  answers int[] not null default '{}',
  score numeric not null,
  max_score int not null,
  late boolean not null default false,
  started_at timestamptz,
  submitted_at timestamptz not null
);
create index if not exists assessment_attempts_student on public.assessment_attempts (assessment_id, student_id);
alter table public.assessment_attempts enable row level security;
drop policy if exists "assessment attempts read" on public.assessment_attempts;
create policy "assessment attempts read" on public.assessment_attempts for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.assessments a where a.id = assessment_id and public.trains_batch(a.batch_id)));
revoke insert, update, delete on public.assessment_attempts from anon, authenticated;
grant select on public.assessment_attempts to authenticated;

-- Student LMS, round 2: doubts on a lesson (with a screenshot), course discussions, materials per class, module quizzes
-- and a batch leaderboard, career prep (resources, coding challenges, mock interviews), refund requests from students,
-- course validity with paid renewal, and phone/desktop alerts.

-- Doubts: a question to the trainer about a lesson (at a second in the video), with an optional screenshot on any message.
alter table public.tickets add column if not exists course_id uuid references public.courses on delete set null;
alter table public.tickets add column if not exists lesson text check (lesson ~ '^(s-)?[0-9a-f-]{36}$');
alter table public.tickets add column if not exists at_second int check (at_second between 0 and 86400);
alter table public.ticket_messages add column if not exists file_path text check (char_length(file_path) <= 300);
-- Screenshots and files on support messages, private: <uploader id>/<file>. Anyone signed in adds to their own folder;
-- the app opens them with the service key after checking the person may see the ticket.
insert into storage.buckets (id, name, public, file_size_limit) values ('ticket-files', 'ticket-files', false, 10485760)
on conflict (id) do nothing;
drop policy if exists "ticket files add" on storage.objects;
create policy "ticket files add" on storage.objects for insert to authenticated with check (
  bucket_id = 'ticket-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Course discussions: Q&A, introductions and project showcase, per course. Students enrolled in the course, its trainers
-- and admins read and post; authors remove their own; trainers and admins remove anything.
create or replace function public.moderates_course(c uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
    or exists (select 1 from public.course_trainers ct where ct.course_id = c and ct.trainer_id = (select auth.uid()))
    or exists (select 1 from public.batches b where b.course_id = c and b.trainer_id = (select auth.uid()));
$$;
revoke execute on function public.moderates_course(uuid) from public, anon;
grant execute on function public.moderates_course(uuid) to authenticated;
create table if not exists public.discussion_posts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  kind text not null check (kind in ('qa', 'intro', 'project')),
  title text not null check (char_length(btrim(title)) between 3 and 150),
  body text not null check (char_length(body) between 1 and 4000),
  url text check (url ~ '^https://' and char_length(url) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists discussion_posts_course on public.discussion_posts (course_id, kind, created_at desc);
create table if not exists public.discussion_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.discussion_posts on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists discussion_replies_post on public.discussion_replies (post_id, created_at);
alter table public.discussion_posts enable row level security;
alter table public.discussion_replies enable row level security;
drop policy if exists "discussion posts read" on public.discussion_posts;
create policy "discussion posts read" on public.discussion_posts for select to authenticated using (public.is_enrolled(course_id) or public.moderates_course(course_id));
drop policy if exists "discussion posts add" on public.discussion_posts;
create policy "discussion posts add" on public.discussion_posts for insert to authenticated with check (
  author_id = (select auth.uid()) and (public.is_enrolled(course_id) or public.moderates_course(course_id)));
drop policy if exists "discussion posts remove" on public.discussion_posts;
create policy "discussion posts remove" on public.discussion_posts for delete to authenticated using (author_id = (select auth.uid()) or public.moderates_course(course_id));
drop policy if exists "discussion replies read" on public.discussion_replies;
create policy "discussion replies read" on public.discussion_replies for select to authenticated using (
  exists (select 1 from public.discussion_posts p where p.id = post_id and (public.is_enrolled(p.course_id) or public.moderates_course(p.course_id))));
drop policy if exists "discussion replies add" on public.discussion_replies;
create policy "discussion replies add" on public.discussion_replies for insert to authenticated with check (author_id = (select auth.uid())
  and exists (select 1 from public.discussion_posts p where p.id = post_id and (public.is_enrolled(p.course_id) or public.moderates_course(p.course_id))));
drop policy if exists "discussion replies remove" on public.discussion_replies;
create policy "discussion replies remove" on public.discussion_replies for delete to authenticated using (author_id = (select auth.uid())
  or exists (select 1 from public.discussion_posts p where p.id = post_id and public.moderates_course(p.course_id)));
revoke update on public.discussion_posts, public.discussion_replies from anon, authenticated;
grant select, insert, delete on public.discussion_posts, public.discussion_replies to authenticated;

-- Materials for one class (slides, code, a dataset): shown with that class on the Live classes page.
alter table public.course_resources add column if not exists session_id uuid references public.class_sessions on delete set null;

-- Module quizzes: a test can belong to a module of the course. Leaderboard: a student can keep themselves off it.
alter table public.assessments add column if not exists module text check (char_length(module) <= 120);
alter table public.profiles add column if not exists hide_leaderboard boolean not null default false;

-- Career prep, added by the Placements team: resume and interview resources and coding challenges, for all students
-- or one course. Students with a course see them; they mark challenges solved (with a link to their solution).
create table if not exists public.career_resources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('resume', 'interview', 'challenge')),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  url text check (url ~ '^https://' and char_length(url) <= 500),
  body text check (char_length(body) <= 4000),
  course_id uuid references public.courses on delete cascade,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (url is not null or body is not null)
);
create index if not exists career_resources_kind on public.career_resources (kind, created_at desc);
alter table public.career_resources enable row level security;
drop policy if exists "career resources read" on public.career_resources;
create policy "career resources read" on public.career_resources for select to authenticated using (
  public.is_team() or (course_id is null and exists (select 1 from public.enrolments e where e.student_id = (select auth.uid()) and e.status = 'active'))
  or public.is_enrolled(course_id));
revoke insert, update, delete on public.career_resources from anon, authenticated;
grant select on public.career_resources to authenticated;
create table if not exists public.challenge_solves (
  resource_id uuid not null references public.career_resources on delete cascade,
  student_id uuid not null default auth.uid() references public.profiles on delete cascade,
  url text check (url ~ '^https://' and char_length(url) <= 500),
  at timestamptz not null default now(),
  primary key (resource_id, student_id)
);
alter table public.challenge_solves enable row level security;
drop policy if exists "challenge solves read" on public.challenge_solves;
create policy "challenge solves read" on public.challenge_solves for select to authenticated using (student_id = (select auth.uid()) or public.is_placement());
drop policy if exists "challenge solves add" on public.challenge_solves;
create policy "challenge solves add" on public.challenge_solves for insert to authenticated with check (student_id = (select auth.uid())
  and exists (select 1 from public.career_resources r where r.id = resource_id and r.kind = 'challenge'));
drop policy if exists "challenge solves remove" on public.challenge_solves;
create policy "challenge solves remove" on public.challenge_solves for delete to authenticated using (student_id = (select auth.uid()));
revoke update on public.challenge_solves from anon, authenticated;
grant select, insert, delete on public.challenge_solves to authenticated;

-- Mock interviews: a student asks (topic, times that suit them), the Placements team schedules one (time, link or room,
-- interviewer) and records feedback and a rating after. Written only by the server.
create table if not exists public.mock_interviews (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  topic text not null check (char_length(btrim(topic)) between 3 and 200),
  note text check (char_length(note) <= 1000),
  status text not null default 'requested' check (status in ('requested', 'scheduled', 'done', 'cancelled')),
  at timestamptz,
  place text check (char_length(place) <= 500),
  interviewer_id uuid references public.profiles on delete set null,
  feedback text check (char_length(feedback) <= 4000),
  rating int check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'scheduled' or at is not null)
);
create index if not exists mock_interviews_student on public.mock_interviews (student_id, created_at desc);
create index if not exists mock_interviews_open on public.mock_interviews (status, at) where status in ('requested', 'scheduled');
alter table public.mock_interviews enable row level security;
drop policy if exists "mock interviews read" on public.mock_interviews;
create policy "mock interviews read" on public.mock_interviews for select to authenticated using (
  student_id = (select auth.uid()) or interviewer_id = (select auth.uid()) or public.is_placement());
revoke insert, update, delete on public.mock_interviews from anon, authenticated;
grant select on public.mock_interviews to authenticated;
drop trigger if exists mock_interviews_history on public.mock_interviews;
create trigger mock_interviews_history after insert or update or delete on public.mock_interviews for each row execute function public.log_change();

-- Refunds: a student can ask for one on their payment (requested). Accounts accepts it (it becomes a refund to pay
-- out, as before) or declines it with a reason. Students read the refunds on their own payments.
alter table public.refunds drop constraint if exists refunds_status_check;
alter table public.refunds add constraint refunds_status_check check (status in ('requested', 'pending', 'paid', 'cancelled', 'declined'));
alter table public.refunds add column if not exists decline_reason text check (char_length(decline_reason) <= 500);
create unique index if not exists refunds_one_request on public.refunds (payment_id) where status = 'requested';
drop policy if exists "refunds own read" on public.refunds;
create policy "refunds own read" on public.refunds for select to authenticated using (
  exists (select 1 from public.payments p where p.id = payment_id and p.student_id = (select auth.uid())));

-- Course validity: months of access per course (blank = lifetime) and a renewal fee (rupees, before GST, like fee).
-- A new enrolment gets access until today + the months; existing enrolments keep lifetime access. When access ends,
-- lessons, classes, materials, tests and discussions lock until the student renews (a paid renewal adds the months
-- from today, or from the end date if it hasn't passed). Admins can also set the end date by hand.
alter table public.courses add column if not exists validity_months int check (validity_months between 1 and 60);
alter table public.courses add column if not exists renewal_fee int check (renewal_fee > 0);
alter table public.enrolments add column if not exists access_until date;
alter table public.payments add column if not exists renewal boolean not null default false;
create or replace function public.enrolment_access() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.access_until is null then
    select ((now() at time zone 'Asia/Kolkata')::date + make_interval(months => c.validity_months))::date into new.access_until
    from public.courses c where c.id = new.course_id and c.validity_months is not null;
  end if;
  return new;
end $$;
drop trigger if exists enrolments_access on public.enrolments;
create trigger enrolments_access before insert on public.enrolments for each row execute function public.enrolment_access();
create or replace function public.renew_access(p_enrolment uuid) returns date language sql security definer set search_path = '' as $$
  update public.enrolments e
  set access_until = (greatest(coalesce(e.access_until, (now() at time zone 'Asia/Kolkata')::date), (now() at time zone 'Asia/Kolkata')::date)
    + make_interval(months => c.validity_months))::date
  from public.courses c where e.id = p_enrolment and c.id = e.course_id and c.validity_months is not null
  returning e.access_until;
$$;
revoke execute on function public.renew_access(uuid) from public, anon, authenticated;
grant execute on function public.renew_access(uuid) to service_role;
create or replace function public.is_enrolled(c uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where course_id = c and student_id = (select auth.uid()) and status = 'active'
    and (access_until is null or access_until >= (now() at time zone 'Asia/Kolkata')::date));
$$;
create or replace function public.in_batch(b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where batch_id = b and student_id = (select auth.uid()) and status = 'active'
    and (access_until is null or access_until >= (now() at time zone 'Asia/Kolkata')::date));
$$;
drop policy if exists "course files read" on storage.objects;
create policy "course files read" on storage.objects for select using (
  bucket_id = 'course-files' and (public.is_content_reader() or (storage.foldername(name))[1] in (
    select course_id::text from public.enrolments where student_id = (select auth.uid()) and status = 'active'
      and (access_until is null or access_until >= (now() at time zone 'Asia/Kolkata')::date))));

-- Phone and desktop alerts (web push): one row per browser that turned them on. Server only.
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Student LMS, round 3: key points on lessons, flashcards with a revision mode, a personal learning plan (target
-- finish date) with a calendar, and a skill check before and after a course.

-- Key points: a short summary of a lesson, shown under the video and in revision mode.
alter table public.course_resources add column if not exists summary text check (char_length(summary) <= 3000);

-- Flashcards for a course (optionally one module), written by content editors, admins and the course's trainers.
-- Students on the course (with access) read them; written only by the server.
create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  module text check (char_length(module) <= 120),
  front text not null check (char_length(btrim(front)) between 1 and 300),
  back text not null check (char_length(btrim(back)) between 1 and 1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists flashcards_course on public.flashcards (course_id, module, created_at);
alter table public.flashcards enable row level security;
drop policy if exists "flashcards read" on public.flashcards;
create policy "flashcards read" on public.flashcards for select to authenticated using (
  public.is_enrolled(course_id) or public.moderates_course(course_id) or public.is_content_reader());
revoke insert, update, delete on public.flashcards from anon, authenticated;
grant select on public.flashcards to authenticated;

-- Each student's place with each card (Leitner boxes 1-5: a card they know comes back after 1, 2, 4, 8, then 16 days).
create table if not exists public.flashcard_reviews (
  card_id uuid not null references public.flashcards on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  box int not null check (box between 1 and 5),
  due_on date not null,
  reviewed_at timestamptz not null default now(),
  primary key (card_id, student_id)
);
create index if not exists flashcard_reviews_student on public.flashcard_reviews (student_id, due_on);
alter table public.flashcard_reviews enable row level security;
drop policy if exists "flashcard reviews own" on public.flashcard_reviews;
create policy "flashcard reviews own" on public.flashcard_reviews for select to authenticated using (student_id = (select auth.uid()));
revoke insert, update, delete on public.flashcard_reviews from anon, authenticated;
grant select on public.flashcard_reviews to authenticated;

-- Learning plan: the date a student wants to finish a course by (set on My plan).
alter table public.enrolments add column if not exists target_on date;

-- Skill check: questions per course, each on one of the course's skills, taken before starting and again at the end.
-- Questions hold the answers, so only editors, admins and the course's trainers read them; students get them from the server.
create table if not exists public.skill_questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  skill text not null check (char_length(btrim(skill)) between 1 and 80),
  prompt text not null check (char_length(btrim(prompt)) between 3 and 500),
  options text[] not null check (cardinality(options) between 2 and 6),
  answer int not null check (answer >= 0 and answer < cardinality(options)),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists skill_questions_course on public.skill_questions (course_id, sort_order, created_at);
alter table public.skill_questions enable row level security;
drop policy if exists "skill questions read" on public.skill_questions;
create policy "skill questions read" on public.skill_questions for select to authenticated using (public.is_content_reader() or public.moderates_course(course_id));
revoke insert, update, delete on public.skill_questions from anon, authenticated;
grant select on public.skill_questions to authenticated;

-- A student's result: right and total per skill ({"Docker": [3, 4], ...}), once before and once after. Server only.
create table if not exists public.skill_checks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete cascade,
  kind text not null check (kind in ('before', 'after')),
  scores jsonb not null,
  right_count int not null check (right_count >= 0),
  total int not null check (total > 0 and right_count <= total),
  taken_at timestamptz not null default now(),
  unique (student_id, course_id, kind)
);
alter table public.skill_checks enable row level security;
drop policy if exists "skill checks read" on public.skill_checks;
create policy "skill checks read" on public.skill_checks for select to authenticated using (student_id = (select auth.uid()) or public.moderates_course(course_id));
revoke insert, update, delete on public.skill_checks from anon, authenticated;
grant select on public.skill_checks to authenticated;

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

-- HR's own assessment on a performance review, after the manager's: a rating (1–5) and a note.
-- Written by HR through the server (service key); people read it on their own reviews like the rest of the review.
alter table public.reviews
  add column if not exists hr_rating smallint check (hr_rating between 1 and 5),
  add column if not exists hr_note text check (char_length(hr_note) <= 2000),
  add column if not exists hr_at timestamptz,
  add column if not exists hr_by uuid references public.profiles(id) on delete set null;

-- Class ratings and "can't make it" notes, plus a security and speed tidy-up (from the live database check, 26 Dec 2026).

-- A. Students rate a class after it (1 to 5, optional comment), and tell the trainer before it when they can't make it.
--    Only the student, the batch's trainer and admins can read them; the server writes them.
create table if not exists public.class_feedback (
  session_id uuid not null references public.class_sessions on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  primary key (session_id, student_id)
);
create index if not exists class_feedback_student_id_idx on public.class_feedback (student_id);
alter table public.class_feedback enable row level security;
drop policy if exists "class feedback read" on public.class_feedback;
create policy "class feedback read" on public.class_feedback for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.class_sessions s where s.id = session_id and public.trains_batch(s.batch_id)));
revoke insert, update, delete on public.class_feedback from anon, authenticated;
grant select on public.class_feedback to authenticated;

create table if not exists public.class_absences (
  session_id uuid not null references public.class_sessions on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 2 and 300),
  created_at timestamptz not null default now(),
  primary key (session_id, student_id)
);
create index if not exists class_absences_student_id_idx on public.class_absences (student_id);
alter table public.class_absences enable row level security;
drop policy if exists "class absences read" on public.class_absences;
create policy "class absences read" on public.class_absences for select to authenticated using (
  student_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.class_sessions s where s.id = session_id and public.trains_batch(s.batch_id)));
revoke insert, update, delete on public.class_absences from anon, authenticated;
grant select on public.class_absences to authenticated;

-- B. Security and speed tidy-up.
-- B1. Trigger functions run on their own; nobody needs to call them through the API.
revoke execute on function
  public.assign_receipt_no(), public.enrolment_access(), public.guard_profile_role(),
  public.handle_new_user(), public.log_change(), public.notify_lead_owner(),
  public.payment_supply_state(), public.record_batch_move(), public.stamp_staff_details(),
  public.tell_academics_enrolment()
from public, anon, authenticated;

-- B2. Seat counts are read by signed-in staff and the server only.
revoke execute on function public.seats_taken(uuid) from public, anon;
grant execute on function public.seats_taken(uuid) to authenticated, service_role;

-- B3. An index on every foreign key, so lookups by student, batch, course or person
--    stay fast as the data grows (and deleting a person doesn't scan whole tables).
create index if not exists announcements_batch_id_idx on public.announcements (batch_id);
create index if not exists announcements_course_id_idx on public.announcements (course_id);
create index if not exists announcements_created_by_idx on public.announcements (created_by);
create index if not exists assessment_attempts_student_id_idx on public.assessment_attempts (student_id);
create index if not exists assessment_results_marked_by_idx on public.assessment_results (marked_by);
create index if not exists assessments_created_by_idx on public.assessments (created_by);
create index if not exists assignments_batch_id_idx on public.assignments (batch_id);
create index if not exists attendance_marked_by_idx on public.attendance (marked_by);
create index if not exists attendance_student_id_idx on public.attendance (student_id);
create index if not exists batch_moves_enrolment_id_idx on public.batch_moves (enrolment_id);
create index if not exists batch_moves_from_batch_idx on public.batch_moves (from_batch);
create index if not exists batch_moves_moved_by_idx on public.batch_moves (moved_by);
create index if not exists batch_moves_to_batch_idx on public.batch_moves (to_batch);
create index if not exists broadcasts_sent_by_idx on public.broadcasts (sent_by);
create index if not exists candidates_created_by_idx on public.candidates (created_by);
create index if not exists candidates_profile_id_idx on public.candidates (profile_id);
create index if not exists career_resources_course_id_idx on public.career_resources (course_id);
create index if not exists career_resources_created_by_idx on public.career_resources (created_by);
create index if not exists cash_logs_course_id_idx on public.cash_logs (course_id);
create index if not exists cash_logs_decided_by_idx on public.cash_logs (decided_by);
create index if not exists cash_logs_instalment_id_idx on public.cash_logs (instalment_id);
create index if not exists cash_logs_logged_by_idx on public.cash_logs (logged_by);
create index if not exists cash_logs_payment_id_idx on public.cash_logs (payment_id);
create index if not exists cash_logs_student_id_idx on public.cash_logs (student_id);
create index if not exists challenge_solves_student_id_idx on public.challenge_solves (student_id);
create index if not exists class_messages_author_id_idx on public.class_messages (author_id);
create index if not exists companies_created_by_idx on public.companies (created_by);
create index if not exists companies_recorded_by_idx on public.companies (recorded_by);
create index if not exists company_notes_created_by_idx on public.company_notes (created_by);
create index if not exists coupons_course_id_idx on public.coupons (course_id);
create index if not exists course_resources_batch_id_idx on public.course_resources (batch_id);
create index if not exists course_resources_course_id_idx on public.course_resources (course_id);
create index if not exists course_resources_session_id_idx on public.course_resources (session_id);
create index if not exists course_trainers_trainer_id_idx on public.course_trainers (trainer_id);
create index if not exists courses_review_by_idx on public.courses (review_by);
create index if not exists courses_track_idx on public.courses (track);
create index if not exists daily_reports_comment_by_idx on public.daily_reports (comment_by);
create index if not exists departments_head_id_idx on public.departments (head_id);
create index if not exists discussion_posts_author_id_idx on public.discussion_posts (author_id);
create index if not exists discussion_replies_author_id_idx on public.discussion_replies (author_id);
create index if not exists documents_created_by_idx on public.documents (created_by);
create index if not exists documents_department_id_idx on public.documents (department_id);
create index if not exists documents_recorded_by_idx on public.documents (recorded_by);
create index if not exists enrolments_course_id_idx on public.enrolments (course_id);
create index if not exists enrolments_payment_id_idx on public.enrolments (payment_id);
create index if not exists expenses_created_by_idx on public.expenses (created_by);
create index if not exists expenses_decided_by_idx on public.expenses (decided_by);
create index if not exists flashcards_created_by_idx on public.flashcards (created_by);
create index if not exists hr_requests_decided_by_idx on public.hr_requests (decided_by);
create index if not exists hr_requests_recorded_by_idx on public.hr_requests (recorded_by);
create index if not exists improvement_plans_created_by_idx on public.improvement_plans (created_by);
create index if not exists improvement_plans_user_id_idx on public.improvement_plans (user_id);
create index if not exists incentive_payouts_expense_id_idx on public.incentive_payouts (expense_id);
create index if not exists incentive_payouts_paid_by_idx on public.incentive_payouts (paid_by);
create index if not exists instalments_course_id_idx on public.instalments (course_id);
create index if not exists instalments_created_by_idx on public.instalments (created_by);
create index if not exists instalments_payment_id_idx on public.instalments (payment_id);
create index if not exists interviews_recorded_by_idx on public.interviews (recorded_by);
create index if not exists invoices_created_by_idx on public.invoices (created_by);
create index if not exists invoices_recorded_by_idx on public.invoices (recorded_by);
create index if not exists issues_assignee_id_idx on public.issues (assignee_id);
create index if not exists issues_raised_by_idx on public.issues (raised_by);
create index if not exists issues_recorded_by_idx on public.issues (recorded_by);
create index if not exists leave_requests_decided_by_idx on public.leave_requests (decided_by);
create index if not exists leave_requests_manager_id_idx on public.leave_requests (manager_id);
create index if not exists lesson_captions_updated_by_idx on public.lesson_captions (updated_by);
create index if not exists lesson_notes_course_id_idx on public.lesson_notes (course_id);
create index if not exists lesson_progress_course_id_idx on public.lesson_progress (course_id);
create index if not exists meetings_created_by_idx on public.meetings (created_by);
create index if not exists mock_interviews_interviewer_id_idx on public.mock_interviews (interviewer_id);
create index if not exists openings_company_id_idx on public.openings (company_id);
create index if not exists openings_created_by_idx on public.openings (created_by);
create index if not exists openings_recorded_by_idx on public.openings (recorded_by);
create index if not exists payment_matches_recorded_by_idx on public.payment_matches (recorded_by);
create index if not exists payments_batch_id_idx on public.payments (batch_id);
create index if not exists payments_coupon_id_idx on public.payments (coupon_id);
create index if not exists payments_recorded_by_idx on public.payments (recorded_by);
create index if not exists payroll_runs_created_by_idx on public.payroll_runs (created_by);
create index if not exists payroll_runs_finalised_by_idx on public.payroll_runs (finalised_by);
create index if not exists payroll_runs_paid_by_idx on public.payroll_runs (paid_by);
create index if not exists placement_applications_applied_by_idx on public.placement_applications (applied_by);
create index if not exists placement_applications_recorded_by_idx on public.placement_applications (recorded_by);
create index if not exists placement_interviews_created_by_idx on public.placement_interviews (created_by);
create index if not exists placement_interviews_recorded_by_idx on public.placement_interviews (recorded_by);
create index if not exists placement_students_updated_by_idx on public.placement_students (updated_by);
create index if not exists placements_course_id_idx on public.placements (course_id);
create index if not exists placements_student_id_idx on public.placements (student_id);
create index if not exists posts_created_by_idx on public.posts (created_by);
create index if not exists posts_review_by_idx on public.posts (review_by);
create index if not exists projects_created_by_idx on public.projects (created_by);
create index if not exists projects_owner_id_idx on public.projects (owner_id);
create index if not exists purchase_requests_decided_by_idx on public.purchase_requests (decided_by);
create index if not exists purchase_requests_department_id_idx on public.purchase_requests (department_id);
create index if not exists purchase_requests_expense_id_idx on public.purchase_requests (expense_id);
create index if not exists purchase_requests_recorded_by_idx on public.purchase_requests (recorded_by);
create index if not exists purchase_requests_vendor_id_idx on public.purchase_requests (vendor_id);
create index if not exists recognitions_created_by_idx on public.recognitions (created_by);
create index if not exists recognitions_user_id_idx on public.recognitions (user_id);
create index if not exists referrals_referred_id_idx on public.referrals (referred_id);
create index if not exists refunds_decided_by_idx on public.refunds (decided_by);
create index if not exists refunds_requested_by_idx on public.refunds (requested_by);
create index if not exists registration_links_approved_by_idx on public.registration_links (approved_by);
create index if not exists registration_links_created_by_idx on public.registration_links (created_by);
create index if not exists registration_links_payment_id_idx on public.registration_links (payment_id);
create index if not exists resignations_decided_by_idx on public.resignations (decided_by);
create index if not exists resignations_handover_to_idx on public.resignations (handover_to);
create index if not exists resignations_recorded_by_idx on public.resignations (recorded_by);
create index if not exists reviews_created_by_idx on public.reviews (created_by);
create index if not exists reviews_hr_by_idx on public.reviews (hr_by);
create index if not exists reviews_manager_by_idx on public.reviews (manager_by);
create index if not exists reviews_recorded_by_idx on public.reviews (recorded_by);
create index if not exists reviews_reviewer_id_idx on public.reviews (reviewer_id);
create index if not exists salary_structures_created_by_idx on public.salary_structures (created_by);
create index if not exists skill_checks_course_id_idx on public.skill_checks (course_id);
create index if not exists staff_attendance_edited_by_idx on public.staff_attendance (edited_by);
create index if not exists staff_documents_added_by_idx on public.staff_documents (added_by);
create index if not exists staff_documents_verified_by_idx on public.staff_documents (verified_by);
create index if not exists student_documents_verified_by_idx on public.student_documents (verified_by);
create index if not exists submissions_reviewed_by_idx on public.submissions (reviewed_by);
create index if not exists submissions_student_id_idx on public.submissions (student_id);
create index if not exists task_comments_author_id_idx on public.task_comments (author_id);
create index if not exists testimonials_course_id_idx on public.testimonials (course_id);
create index if not exists ticket_messages_author_id_idx on public.ticket_messages (author_id);
create index if not exists tickets_course_id_idx on public.tickets (course_id);
create index if not exists trainer_payouts_expense_id_idx on public.trainer_payouts (expense_id);
create index if not exists trainer_payouts_recorded_by_idx on public.trainer_payouts (recorded_by);
create index if not exists trainer_rates_recorded_by_idx on public.trainer_rates (recorded_by);
create index if not exists vacancies_created_by_idx on public.vacancies (created_by);
create index if not exists vacancies_department_id_idx on public.vacancies (department_id);
create index if not exists vacancies_reports_to_idx on public.vacancies (reports_to);
create index if not exists vendors_created_by_idx on public.vendors (created_by);
create index if not exists vendors_recorded_by_idx on public.vendors (recorded_by);

-- Batch change requests, student numbers for the student ID card, Zoom meetings on classes,
-- a company assets register, new joiner checklists and policies people confirm they've read.

-- A. Students ask to move to another batch of their course (or to be put in one); an admin approves or declines.
create table if not exists public.batch_requests (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  from_batch uuid references public.batches on delete set null,
  to_batch uuid not null references public.batches on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 2 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  note text check (char_length(note) <= 500),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists batch_requests_one_open on public.batch_requests (enrolment_id) where status = 'pending';
create index if not exists batch_requests_student_id_idx on public.batch_requests (student_id);
create index if not exists batch_requests_from_batch_idx on public.batch_requests (from_batch);
create index if not exists batch_requests_to_batch_idx on public.batch_requests (to_batch);
create index if not exists batch_requests_decided_by_idx on public.batch_requests (decided_by);
alter table public.batch_requests enable row level security;
drop policy if exists "batch requests read" on public.batch_requests;
create policy "batch requests read" on public.batch_requests for select to authenticated using (student_id = (select auth.uid()) or public.is_admin());
revoke insert, update, delete on public.batch_requests from anon, authenticated;
grant select on public.batch_requests to authenticated;

-- B. A student number on every account (ARKS00001…), shown on the student ID card. New accounts get the next one;
--    only admins can change it.
create sequence if not exists public.student_code_seq;
alter table public.profiles add column if not exists student_code text unique check (student_code is null or student_code ~ '^ARKS[0-9]{5,}$');
with s as (select id, row_number() over (order by created_at, id) n from public.profiles where role::text = 'student' and student_code is null)
update public.profiles p set student_code = 'ARKS' || lpad((coalesce((select max(substring(student_code from 5)::int) from public.profiles where student_code is not null), 0) + s.n)::text, 5, '0')
from s where p.id = s.id;
select setval('public.student_code_seq', coalesce((select max(substring(student_code from 5)::int) from public.profiles where student_code is not null), 0) + 1, false);
create or replace function public.next_student_code() returns text language sql volatile set search_path = '' as $$
  select 'ARKS' || lpad(n::text, greatest(5, length(n::text)), '0') from (select nextval('public.student_code_seq') n) s;
$$;
revoke execute on function public.next_student_code() from public, anon, authenticated;
alter table public.profiles alter column student_code set default public.next_student_code();

create or replace function public.guard_profile_role()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead
      or new.sales_level is distinct from old.sales_level or new.reports_to is distinct from old.reports_to or new.extra_roles is distinct from old.extra_roles then
      raise exception 'Only admins can change roles';
    end if;
    if not public.is_hr() and (new.employee_code is distinct from old.employee_code or new.department_id is distinct from old.department_id
      or new.designation is distinct from old.designation or new.joined_on is distinct from old.joined_on
      or new.employment_type is distinct from old.employment_type or new.employment_status is distinct from old.employment_status) then
      raise exception 'Only admins and HR can change employee details';
    end if;
    if (select auth.uid()) <> old.id and (new.full_name is distinct from old.full_name or new.phone is distinct from old.phone or new.on_leave is distinct from old.on_leave
      or new.email_alerts is distinct from old.email_alerts or new.daily_email is distinct from old.daily_email or new.class_reminders is distinct from old.class_reminders) then
      raise exception 'Only admins can change someone else''s profile';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if new.student_code is distinct from old.student_code then new.student_code = old.student_code; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $function$;

-- C. A class can carry the Zoom meeting made for it: the trainer starts it as host, and it goes when the class does.
alter table public.class_sessions add column if not exists zoom_id text check (zoom_id is null or zoom_id ~ '^[0-9]{6,15}$');
-- Only the server sets it (a trainer could otherwise point their class at another class's meeting and get its host link).
create or replace function public.guard_class_zoom() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then new.zoom_id = null;
    elsif new.zoom_id is distinct from old.zoom_id then new.zoom_id = old.zoom_id; end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_class_zoom() from public, anon, authenticated;
drop trigger if exists class_sessions_zoom_guard on public.class_sessions;
create trigger class_sessions_zoom_guard before insert or update on public.class_sessions for each row execute function public.guard_class_zoom();

-- D. Company assets (laptops, phones, SIMs, ID cards…): what there is and who has it. HR and admins manage the list;
--    people see what they hold. Every change goes into the history.
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('laptop', 'phone', 'sim', 'id_card', 'other')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  serial text check (char_length(serial) <= 80),
  holder_id uuid references public.profiles on delete set null,
  issued_on date,
  note text check (char_length(note) <= 500),
  recorded_by uuid references public.profiles on delete set null, -- who last changed it (the history names them)
  created_at timestamptz not null default now()
);
create index if not exists assets_holder_id_idx on public.assets (holder_id);
create index if not exists assets_recorded_by_idx on public.assets (recorded_by);
alter table public.assets enable row level security;
drop policy if exists "assets read" on public.assets;
create policy "assets read" on public.assets for select to authenticated using (public.is_hr() or public.is_admin() or holder_id = (select auth.uid()));
revoke insert, update, delete on public.assets from anon, authenticated;
grant select on public.assets to authenticated;
drop trigger if exists assets_history on public.assets;
create trigger assets_history after insert or update or delete on public.assets for each row execute function public.log_change();

-- E. A checklist for each new joiner (documents, bank details, laptop, accounts…); HR ticks the steps.
create table if not exists public.onboarding_steps (
  user_id uuid not null references public.profiles on delete cascade,
  step text not null check (step ~ '^[a-z_]{2,30}$'),
  done_by uuid references public.profiles on delete set null,
  done_at timestamptz not null default now(),
  primary key (user_id, step)
);
create index if not exists onboarding_steps_done_by_idx on public.onboarding_steps (done_by);
alter table public.onboarding_steps enable row level security;
drop policy if exists "onboarding read" on public.onboarding_steps;
create policy "onboarding read" on public.onboarding_steps for select to authenticated using (public.is_hr() or public.is_admin() or user_id = (select auth.uid()));
revoke insert, update, delete on public.onboarding_steps from anon, authenticated;
grant select on public.onboarding_steps to authenticated;

-- F. Policies people must confirm they've read: who confirmed, and when.
alter table public.documents add column if not exists needs_ack boolean not null default false;
create table if not exists public.document_acks (
  document_id uuid not null references public.documents on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  acked_at timestamptz not null default now(),
  primary key (document_id, user_id)
);
create index if not exists document_acks_user_id_idx on public.document_acks (user_id);
alter table public.document_acks enable row level security;
drop policy if exists "document acks read" on public.document_acks;
create policy "document acks read" on public.document_acks for select to authenticated using (user_id = (select auth.uid()) or public.is_hr() or public.is_admin() or public.is_ops());
revoke insert, update, delete on public.document_acks from anon, authenticated;
grant select on public.document_acks to authenticated;

-- Classes get Google Meet links instead of Zoom meetings: a Meet link is just the class link (meet_url), with no
-- meeting to keep track of, so the Zoom meeting column and its guard go. (No class had a Zoom meeting.)
drop trigger if exists class_sessions_zoom_guard on public.class_sessions;
drop function if exists public.guard_class_zoom();
alter table public.class_sessions drop column if exists zoom_id;

-- Other portals: a renewals list for Operations (domain, software, internet, insurance, rent… with reminders before
-- they're due), a record of student profiles sent to a company from Placements, and blog posts that go live later.

-- A. Renewals: what the company must renew and when. Operations and admins manage the list (through the server);
-- Operations, Accounts and admins can read it. every_months empty = a one-off date.
create table if not exists public.renewals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind text not null default 'software' check (kind in ('domain', 'software', 'internet', 'insurance', 'rent', 'licence', 'maintenance', 'other')),
  vendor_id uuid references public.vendors on delete set null,
  amount integer check (amount > 0),
  every_months smallint check (every_months between 1 and 60),
  due_on date not null,
  owner_id uuid references public.profiles on delete set null,
  note text check (char_length(note) <= 500),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists renewals_due_on_idx on public.renewals (due_on);
create index if not exists renewals_vendor_id_idx on public.renewals (vendor_id);
create index if not exists renewals_owner_id_idx on public.renewals (owner_id);
create index if not exists renewals_recorded_by_idx on public.renewals (recorded_by);
alter table public.renewals enable row level security;
drop policy if exists "renewals read" on public.renewals;
create policy "renewals read" on public.renewals for select to authenticated using (public.is_ops() or public.is_finance() or public.is_admin());
revoke insert, update, delete on public.renewals from anon, authenticated;
grant select on public.renewals to authenticated;
drop trigger if exists renewals_history on public.renewals;
create trigger renewals_history after insert or update or delete on public.renewals for each row execute function public.log_change();

-- B. Profiles sent to a company: which students, to whom, and until when the link works. The company opens a signed
-- link (read with the service key); Placements and admins can read the record.
create table if not exists public.profile_shares (
  id uuid primary key default gen_random_uuid(),
  opening_id uuid not null references public.openings on delete cascade,
  student_ids uuid[] not null check (cardinality(student_ids) between 1 and 50),
  sent_to text not null check (char_length(sent_to) between 3 and 200),
  message text check (char_length(message) <= 1000),
  expires_on date not null,
  sent_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists profile_shares_opening_id_idx on public.profile_shares (opening_id);
create index if not exists profile_shares_sent_by_idx on public.profile_shares (sent_by);
alter table public.profile_shares enable row level security;
drop policy if exists "profile shares read" on public.profile_shares;
create policy "profile shares read" on public.profile_shares for select to authenticated using (public.is_placement() or public.is_admin());
revoke insert, update, delete on public.profile_shares from anon, authenticated;
grant select on public.profile_shares to authenticated;

-- C. Scheduled blog posts: a published post shows on the website once its date and time (published_at) has come.
-- Editors still see it before then.
drop policy if exists "published posts readable" on public.posts;
create policy "published posts readable" on public.posts for select using ((published and (published_at is null or published_at <= now())) or public.is_content_reader());

-- Two-step sign-in for admins, HR and Accounts, and students' right to have their data deleted.

-- 1) Two-step sign-in. The app sends admins, HR and Accounts to /two-step after their password until they enter a code
-- from their authenticator app (Supabase's TOTP, which every project has on). The database agrees: anyone who has set up
-- two-step gets their staff powers only in a session where they entered the code (aal2). People who haven't set it up
-- (students, and everyone else) are unaffected.
create or replace function public.two_step_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()->>'aal'), '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors where user_id = (select auth.uid()) and status = 'verified');
$$;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and not is_demo);
$$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;
create or replace function public.is_finance() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'accounts') or (role::text <> 'student' and 'accounts' = any(extra_roles))));
$$;
create or replace function public.is_hr() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'hr') or (role::text <> 'student' and 'hr' = any(extra_roles))));
$$;
create or replace function public.is_ops() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'operations') or (role::text <> 'student' and 'operations' = any(extra_roles))));
$$;
create or replace function public.is_placement() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'placement') or (role::text <> 'student' and 'placement' = any(extra_roles))));
$$;
create or replace function public.is_editor() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and not is_demo
    and (role::text in ('admin', 'manager') or (role::text <> 'student' and 'manager' = any(extra_roles))));
$$;
create or replace function public.is_content_reader() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid())
    and (role::text in ('admin', 'manager') or (role::text <> 'student' and 'manager' = any(extra_roles))));
$$;
create or replace function public.is_counsellor() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and not is_demo);
$$;
create or replace function public.is_sales_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and sales_level <> 'bda' and not is_demo);
$$;
create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.profiles where id = (select auth.uid())
    and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts', 'placement', 'operations') and not is_demo);
$$;
create or replace function public.trains_batch(b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.two_step_ok() and exists (select 1 from public.batches where id = b and trainer_id = (select auth.uid()));
$$;
create or replace function public.my_sales_tree() returns uuid[] language sql stable security definer set search_path = '' as $$
  with recursive t(id) as (
    select id from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and not is_demo and public.two_step_ok()
    union
    select p.id from public.profiles p join t on p.reports_to = t.id where p.role::text = 'counsellor'
  )
  select coalesce(array_agg(id), '{}') from t;
$$;

-- 2) Deleting a student's data on request (India's DPDP Act). The student asks from their profile; an admin deletes it from
-- the student's page. Payments, instalments and cash records stay for tax and accounts, under a profile renamed "Deleted
-- student"; everything else about them goes. Their sign-in is closed by the app (Supabase Auth), and their files deleted.
alter table public.profiles
  add column if not exists delete_requested_at timestamptz,
  add column if not exists delete_reason text check (length(delete_reason) <= 1000),
  add column if not exists erased_at timestamptz;

-- Returns their files (bucket, path) for the caller to delete from storage. Service role only.
create or replace function public.erase_student(sid uuid, by uuid) returns table (bucket text, path text)
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  ids text[];
  digits text;
begin
  select * into p from public.profiles where id = sid for update;
  if p.id is null or p.role::text <> 'student' then raise exception 'Only a student''s data can be deleted here'; end if;
  digits := regexp_replace(coalesce(p.phone, ''), '\D', '', 'g');

  -- every logged row that's about to go, so its history (which holds the old values) goes with it
  select array_agg(x) into ids from (
    select sid::text as x
    union all select id::text from public.enquiries where student_id = sid or (p.email is not null and lower(email) = lower(p.email)) or (length(digits) >= 6 and phone = p.phone)
    union all select id::text from public.testimonials where student_id = sid
    union all select id::text from public.placements where student_id = sid
    union all select id::text from public.enrolments where student_id = sid
    union all select id::text from public.student_documents where student_id = sid
    union all select id::text from public.submissions where student_id = sid
    union all select id::text from public.assessment_results where student_id = sid
    union all select id::text from public.tickets where student_id = sid
    union all select id::text from public.mock_interviews where student_id = sid
    union all select id::text from public.placement_applications where student_id = sid
  ) t;

  return query select o.bucket_id::text, o.name::text from storage.objects o
    where (o.bucket_id = 'student-files' and o.name like 'students/' || sid || '/%')
       or (o.bucket_id in ('submission-files', 'ticket-files') and o.name like sid || '/%');

  -- leads and website records about them
  delete from public.enquiries where student_id = sid or (p.email is not null and lower(email) = lower(p.email)) or (length(digits) >= 6 and phone = p.phone);
  update public.registration_links set name = 'Deleted student', email = null, phone = null
    where (p.email is not null and lower(email) = lower(p.email)) or (length(digits) >= 6 and phone = p.phone);
  delete from public.testimonials where student_id = sid;
  delete from public.placements where student_id = sid;
  delete from public.profile_shares where student_ids = array[sid];
  update public.profile_shares set student_ids = array_remove(student_ids, sid) where sid = any(student_ids);
  update public.coupons set active = false, referrer = null where referrer_id = sid;

  -- their learning, classes, questions, documents and career records
  delete from public.enrolments where student_id = sid; -- and their batch moves and requests
  delete from public.attendance where student_id = sid;
  delete from public.class_absences where student_id = sid;
  delete from public.class_feedback where student_id = sid;
  delete from public.class_messages where author_id = sid;
  delete from public.assessment_attempts where student_id = sid;
  delete from public.assessment_results where student_id = sid;
  delete from public.submissions where student_id = sid;
  delete from public.lesson_progress where student_id = sid;
  delete from public.lessons_watched where student_id = sid;
  delete from public.lesson_notes where student_id = sid;
  delete from public.learning_days where student_id = sid;
  delete from public.flashcard_reviews where student_id = sid;
  delete from public.challenge_solves where student_id = sid;
  delete from public.skill_checks where student_id = sid;
  delete from public.discussion_replies where author_id = sid;
  delete from public.discussion_posts where author_id = sid;
  delete from public.tickets where student_id = sid;
  delete from public.student_documents where student_id = sid;
  delete from public.placement_applications where student_id = sid;
  delete from public.placement_students where student_id = sid;
  delete from public.mock_interviews where student_id = sid;
  delete from public.document_acks where user_id = sid;
  delete from public.push_subscriptions where user_id = sid;
  delete from public.notifications where user_id = sid or url like '%' || sid || '%';

  update public.profiles set full_name = 'Deleted student', email = null, phone = null, date_of_birth = null, city = null, address = null,
    qualification = null, specialization = null, college = null, graduation_year = null, linkedin_url = null, emergency_name = null,
    emergency_relation = null, emergency_phone = null, state_code = null, signup_channel = null,
    email_alerts = false, daily_email = false, class_reminders = false, delete_requested_at = null, delete_reason = null, erased_at = now()
    where id = sid;

  delete from public.change_log where row_id = any(ids);
  update public.change_log set actor_name = 'Deleted student' where actor_id = sid;
  insert into public.change_log (actor_id, actor_name, table_name, row_id, action, label, changed)
    values (by, (select coalesce(nullif(full_name, ''), email) from public.profiles where id = by), 'profiles', sid::text, 'update', 'Data deleted at the student''s request', '{}');
end $$;
revoke all on function public.erase_student(uuid, uuid) from public, anon, authenticated;
grant execute on function public.erase_student(uuid, uuid) to service_role;

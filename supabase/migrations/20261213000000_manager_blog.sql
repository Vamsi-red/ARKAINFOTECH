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

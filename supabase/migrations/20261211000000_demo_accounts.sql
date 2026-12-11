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

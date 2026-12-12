-- QA fixes (2026-12-12 audit).

-- BUG-01: students could overwrite their own signup_channel (skews source reports). It may be set once, never changed.
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo then
      raise exception 'Only admins can change roles';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

-- BUG-02: the public file store accepted HTML/JS. Images (incl. SVG logos) and PDFs only.
update storage.buckets set allowed_mime_types = array['image/png','image/jpeg','image/webp','image/avif','image/gif','image/svg+xml','application/pdf'] where id = 'public-media';

-- BUG-03: visitors hit "permission denied for function" (e.g. listing public files) because these helpers
-- were not executable by anon. They return false for visitors, so allowing them is safe.
grant execute on function public.is_counsellor(), public.is_team(), public.trains_batch(uuid), public.in_batch(uuid) to anon;

-- PERF-01: lookups that run on every form submit, import, checkout visit and report.
create index if not exists enquiries_phone_idx on public.enquiries (phone);
create index if not exists enquiries_student_idx on public.enquiries (student_id) where student_id is not null;
create index if not exists enquiries_course_source_idx on public.enquiries (course_id, source);
create index if not exists payments_status_paid_idx on public.payments (status, paid_at desc);
create index if not exists payments_course_idx on public.payments (course_id);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id);

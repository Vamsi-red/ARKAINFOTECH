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

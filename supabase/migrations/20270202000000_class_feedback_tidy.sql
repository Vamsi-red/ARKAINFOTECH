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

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

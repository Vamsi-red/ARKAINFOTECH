-- Sprint 2: course completion + verifiable certificates.
alter table public.enrolments
  add column completed_at timestamptz,
  add column certificate_code text unique check (certificate_code ~ '^[A-Z0-9]{10}$');
create index enrolments_batch_idx on public.enrolments (batch_id);

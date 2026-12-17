-- Guided registration (/enrol): several courses in one payment, 18% GST on top,
-- and counsellor links that lock the agreed fee.

alter table public.payments
  add column if not exists course_ids uuid[],                     -- every course this payment enrols (course_id = the first one)
  add column if not exists gst_amount integer not null default 0 check (gst_amount >= 0), -- paise, included in amount
  add column if not exists link_code text;

-- A counsellor fixes courses + fee for one person and sends /enrol/<code>.
-- Only server code (service role, after an auth check) reads or writes it, so RLS has no policies.
create table if not exists public.registration_links (
  code text primary key check (code ~ '^[A-Z0-9]{6,12}$'),
  enquiry_id uuid references public.enquiries on delete set null,
  name text not null default '',
  email text,
  phone text,
  course_ids uuid[] not null check (cardinality(course_ids) between 1 and 10),
  fee integer not null check (fee > 0),             -- paise, before GST
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  payment_id uuid references public.payments on delete set null,
  cancelled boolean not null default false
);
create index if not exists registration_links_enquiry_idx on public.registration_links (enquiry_id);
alter table public.registration_links enable row level security;

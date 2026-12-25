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

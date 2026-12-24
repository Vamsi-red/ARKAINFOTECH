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

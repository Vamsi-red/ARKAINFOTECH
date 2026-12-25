-- Trainers, accounts and activity: trainer attendance (a class is started, which is the trainer's check-in, or cancelled with a
-- reason), questions from students to their batch's trainer, the academic team told about new enrolments, payment
-- reconciliation, vendors, and trainer pay from the classes held. People only read here: the app checks each step and writes
-- with the service key (class changes go through the trainer's own session); recorded_by names who did it in the history.

-- 1) Trainer attendance. started_at = when the trainer pressed Start class; a cancelled class keeps its row for the record.
alter table public.class_sessions
  add column if not exists started_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text check (char_length(cancel_reason) <= 300);

-- 2) Students ask their batch's trainer: a support ticket with the batch on it. Its trainer reads and answers it; admins see all.
alter table public.tickets add column if not exists batch_id uuid references public.batches on delete set null;
create index if not exists tickets_batch_idx on public.tickets (batch_id, updated_at desc) where batch_id is not null;
drop policy if exists "tickets read" on public.tickets;
create policy "tickets read" on public.tickets for select using (student_id = (select auth.uid()) or public.is_admin()
  or (batch_id is not null and public.trains_batch(batch_id)));
drop policy if exists "ticket messages read" on public.ticket_messages;
create policy "ticket messages read" on public.ticket_messages for select using (
  exists (select 1 from public.tickets t where t.id = ticket_messages.ticket_id
    and (t.student_id = (select auth.uid()) or public.is_admin() or (t.batch_id is not null and public.trains_batch(t.batch_id)))));

-- 3) Every new enrolment tells the academic team: the Academics department's head, or the admins when no head is set.
create or replace function public.tell_academics_enrolment() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  who text;
  course text;
  batch text;
  head uuid;
begin
  if new.status <> 'active' then return null; end if;
  select coalesce(nullif(full_name, ''), email, 'A student') into who from public.profiles where id = new.student_id;
  select title into course from public.courses where id = new.course_id;
  select name into batch from public.batches where id = new.batch_id;
  select d.head_id into head from public.departments d join public.profiles h on h.id = d.head_id
    where d.name = 'Academics' and h.role::text <> 'student' and not h.is_demo limit 1;
  insert into public.notifications (user_id, title, body, url, key)
  select p.id, left('New student: ' || who || ' in ' || coalesce(course, 'a course'), 300),
    case when batch is null then 'No batch yet: put them in one.' else 'In the batch ' || batch || '.' end,
    case p.role::text when 'admin' then '/admin/students/' || new.student_id when 'trainer' then '/trainer' end,
    'enrolment:' || new.id || ':' || p.id
  from public.profiles p
  where not p.is_demo and (p.id = head or (head is null and p.role::text = 'admin'))
  on conflict (key) do nothing;
  return null;
end $$;
drop trigger if exists enrolments_tell_academics on public.enrolments;
create trigger enrolments_tell_academics after insert on public.enrolments for each row execute function public.tell_academics_enrolment();

-- 4) Payment reconciliation: a payment matched with the bank statement (or the Razorpay settlement), on a date, with the line.
create table if not exists public.payment_matches (
  payment_id uuid primary key references public.payments on delete cascade,
  matched_on date not null,
  bank_ref text check (char_length(bank_ref) <= 200),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.payment_matches enable row level security;
drop policy if exists "payment matches read" on public.payment_matches;
create policy "payment matches read" on public.payment_matches for select using (public.is_finance());
drop trigger if exists payment_matches_history on public.payment_matches;
create trigger payment_matches_history after insert or update or delete on public.payment_matches for each row execute function public.log_change();

-- 5) Vendors we pay, with what Accounts needs to pay them; an expense can name its vendor.
create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind text check (char_length(kind) <= 60),
  gstin text check (gstin ~ '^[0-9A-Z]{15}$'),
  phone text check (char_length(phone) <= 20),
  email text check (char_length(email) <= 120),
  pay_to text check (char_length(pay_to) <= 300),
  notes text check (char_length(notes) <= 1000),
  active boolean not null default true,
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists vendors_name_key on public.vendors (lower(btrim(name)));
alter table public.vendors enable row level security;
drop policy if exists "vendors read" on public.vendors;
create policy "vendors read" on public.vendors for select using (public.is_finance());
drop trigger if exists vendors_history on public.vendors;
create trigger vendors_history after insert or update or delete on public.vendors for each row execute function public.log_change();
alter table public.expenses add column if not exists vendor_id uuid references public.vendors on delete set null;
create index if not exists expenses_vendor_idx on public.expenses (vendor_id) where vendor_id is not null;

-- 6) Trainer pay: an hourly rate per batch (paise; none = not paid by the class), and each month's payment to a trainer,
-- recorded as one Trainer payments expense (deleting that expense takes the payment back).
create table if not exists public.trainer_rates (
  batch_id uuid primary key references public.batches on delete cascade,
  rate integer not null check (rate > 0),
  recorded_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.trainer_rates enable row level security;
drop policy if exists "trainer rates read" on public.trainer_rates;
create policy "trainer rates read" on public.trainer_rates for select using (public.is_finance() or public.trains_batch(batch_id));
drop trigger if exists trainer_rates_history on public.trainer_rates;
create trigger trainer_rates_history after insert or update or delete on public.trainer_rates for each row execute function public.log_change();

create table if not exists public.trainer_payouts (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  classes integer not null default 0 check (classes >= 0),
  minutes integer not null default 0 check (minutes >= 0),
  amount integer not null check (amount > 0),
  expense_id uuid references public.expenses on delete cascade,
  paid_on date not null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (trainer_id, month)
);
alter table public.trainer_payouts enable row level security;
drop policy if exists "trainer payouts read" on public.trainer_payouts;
create policy "trainer payouts read" on public.trainer_payouts for select using (public.is_finance() or trainer_id = (select auth.uid()));
drop trigger if exists trainer_payouts_history on public.trainer_payouts;
create trigger trainer_payouts_history after insert or update or delete on public.trainer_payouts for each row execute function public.log_change();

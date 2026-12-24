-- Accounts: an Accounts role (portal /accounts) for the finance team, expenses (bills, vendor and trainer payments,
-- salaries, staff claims) and refunds. People only read here: the app checks each step and writes with the service key.
-- (role::text comparisons, because a new enum value can't be used in the transaction that adds it.)
alter type public.app_role add value if not exists 'accounts';

-- Accounts is part of the team: sees staff profiles and departments like everyone on the team
create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts') and not is_demo);
$$;
drop policy if exists "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts'));

create or replace function public.is_finance() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'accounts') and not is_demo);
$$;
revoke execute on function public.is_finance() from public, anon;
grant execute on function public.is_finance() to authenticated;

-- new Accounts team members land in the Finance department
create or replace function public.stamp_staff_details() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role::text <> 'student' and old.role::text = 'student' then
    if new.employee_code is null then
      loop
        new.employee_code := 'ARK' || lpad(nextval('public.employee_code_seq')::text, 4, '0');
        exit when not exists (select 1 from public.profiles where employee_code = new.employee_code);
      end loop;
    end if;
    new.joined_on := coalesce(new.joined_on, (now() at time zone 'Asia/Kolkata')::date);
    if new.department_id is null then
      select id into new.department_id from public.departments
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' when 'hr' then 'HR' when 'accounts' then 'Finance' end;
    end if;
  end if;
  return new;
end $$;

-- Money going out. Recorded by Accounts (paid, or a bill still to pay) or claimed by a team member
-- (submitted → approved → paid, or rejected). Amounts in paise, GST included in amount.
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category text not null check (length(btrim(category)) between 1 and 60),
  payee text check (payee is null or length(payee) <= 120), -- vendor, trainer, landlord…
  description text not null check (length(btrim(description)) between 1 and 300),
  amount integer not null check (amount > 0),
  gst_amount integer not null default 0 check (gst_amount >= 0 and gst_amount <= amount),
  status text not null default 'paid' check (status in ('submitted', 'approved', 'paid', 'rejected')),
  paid_via text check (paid_via in ('cash', 'upi', 'bank', 'card', 'other')),
  reference text check (reference is null or length(reference) <= 120),
  paid_on date,
  bill_path text check (bill_path is null or bill_path ~ '^expenses/[0-9a-f-]{36}/[^/]+$'),
  claimed_by uuid references public.profiles on delete set null, -- a team member's claim (reimbursement)
  created_by uuid references public.profiles on delete set null,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  note text check (note is null or length(note) <= 300), -- why it was rejected
  created_at timestamptz not null default now(),
  check (status <> 'paid' or paid_on is not null)
);
create index if not exists expenses_day_idx on public.expenses (spent_on desc);
create index if not exists expenses_open_idx on public.expenses (status) where status in ('submitted', 'approved');
create index if not exists expenses_claimed_idx on public.expenses (claimed_by) where claimed_by is not null;
alter table public.expenses enable row level security;
drop policy if exists "expenses read" on public.expenses;
create policy "expenses read" on public.expenses for select using (public.is_finance() or claimed_by = (select auth.uid()));
grant select on public.expenses to authenticated;
drop trigger if exists expenses_history on public.expenses;
create trigger expenses_history after insert or update or delete on public.expenses for each row execute function public.log_change();

-- Money back to a student, against one payment: pending (to pay out) → paid, or cancelled.
-- When everything paid on a payment has been refunded, the app marks the payment refunded.
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments on delete restrict,
  amount integer not null check (amount > 0),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  method text check (method in ('razorpay', 'upi', 'bank', 'cash', 'other')),
  reference text check (reference is null or length(reference) <= 120),
  paid_on date,
  requested_by uuid references public.profiles on delete set null,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'paid' or paid_on is not null)
);
create index if not exists refunds_payment_idx on public.refunds (payment_id);
create index if not exists refunds_open_idx on public.refunds (created_at) where status = 'pending';
alter table public.refunds enable row level security;
drop policy if exists "refunds read" on public.refunds;
create policy "refunds read" on public.refunds for select using (public.is_finance());
grant select on public.refunds to authenticated;
drop trigger if exists refunds_history on public.refunds;
create trigger refunds_history after insert or update or delete on public.refunds for each row execute function public.log_change();

-- Bills and claim receipts: private. Anyone on the team uploads (a claim's file goes up before the claim is saved);
-- Accounts reads all, a team member reads the files of their own claims.
insert into storage.buckets (id, name, public, file_size_limit) values ('accounts-files', 'accounts-files', false, 20971520)
on conflict (id) do nothing;
drop policy if exists "accounts files read" on storage.objects;
create policy "accounts files read" on storage.objects for select using (
  bucket_id = 'accounts-files' and (storage.foldername(name))[1] = 'expenses' and (public.is_finance()
    or exists (select 1 from public.expenses e where e.id::text = (storage.foldername(name))[2] and e.claimed_by = (select auth.uid()))));
drop policy if exists "accounts files add" on storage.objects;
create policy "accounts files add" on storage.objects for insert with check (
  bucket_id = 'accounts-files' and (storage.foldername(name))[1] = 'expenses' and public.is_team()
  and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$');

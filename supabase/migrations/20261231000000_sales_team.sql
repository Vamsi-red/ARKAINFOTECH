-- Sales team, built on counsellor accounts (role stays 'counsellor', shown as "Sales").
-- New tables are read and written only by server code (service role, after an auth check): RLS on, no policies.

-- team lead (sales manager) and leave status
alter table public.profiles
  add column if not exists is_team_lead boolean not null default false,
  add column if not exists on_leave boolean not null default false;

-- only admins may make someone a team lead (people may set their own leave)
create or replace function public.guard_profile_role() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_demo is distinct from old.is_demo or new.is_team_lead is distinct from old.is_team_lead then
      raise exception 'Only admins can change roles';
    end if;
    if new.email is distinct from old.email then new.email = old.email; end if;
    if old.signup_channel is not null and new.signup_channel is distinct from old.signup_channel then new.signup_channel = old.signup_channel; end if;
  end if;
  return new;
end $$;

create or replace function public.is_sales_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text = 'counsellor' and is_team_lead and not is_demo);
$$;
revoke execute on function public.is_sales_lead() from public, anon;
grant execute on function public.is_sales_lead() to authenticated;

-- team leads see and reassign every lead
drop policy if exists "sales lead leads read" on public.enquiries;
drop policy if exists "sales lead leads update" on public.enquiries;
create policy "sales lead leads read" on public.enquiries for select using (public.is_sales_lead());
create policy "sales lead leads update" on public.enquiries for update using (public.is_sales_lead()) with check (public.is_sales_lead());

-- when the lead was first contacted (time-to-first-contact report, auto-reassign)
alter table public.enquiries add column if not exists first_contact_at timestamptz;
update public.enquiries set first_contact_at = updated_at where first_contact_at is null and status <> 'new' and updated_at is not null;
create or replace function public.stamp_first_contact() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.first_contact_at is null and new.status <> 'new' then new.first_contact_at = now(); end if;
  return new;
end $$;
drop trigger if exists enquiries_first_contact on public.enquiries;
create trigger enquiries_first_contact before update on public.enquiries for each row execute function public.stamp_first_contact();

-- who a payment counts towards (the lead owner when it was paid)
alter table public.payments add column if not exists credited_to uuid references public.profiles on delete set null;
create index if not exists payments_credited_idx on public.payments (credited_to, paid_at) where status = 'paid';
update public.payments p set credited_to = (
  select e.owner_id from public.enquiries e where e.student_id = p.student_id and e.owner_id is not null order by e.created_at desc limit 1
) where p.status = 'paid' and p.credited_to is null;

-- monthly targets (month = first day of the month)
create table if not exists public.sales_targets (
  user_id uuid not null references public.profiles on delete cascade,
  month date not null check (extract(day from month) = 1),
  revenue integer not null default 0 check (revenue >= 0),   -- paise, before GST
  enrolments integer not null default 0 check (enrolments >= 0),
  primary key (user_id, month)
);

-- incentive paid out for a month
create table if not exists public.incentive_payouts (
  user_id uuid not null references public.profiles on delete cascade,
  month date not null,
  amount integer not null check (amount >= 0),               -- paise
  paid_at timestamptz not null default now(),
  paid_by uuid references public.profiles on delete set null,
  primary key (user_id, month)
);

-- one-tap call outcomes
create table if not exists public.call_logs (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries on delete cascade,
  user_id uuid references public.profiles on delete set null,
  outcome text not null check (outcome in ('connected', 'no_answer', 'busy', 'callback', 'wrong_number')),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists call_logs_enquiry_idx on public.call_logs (enquiry_id, created_at desc);
create index if not exists call_logs_user_idx on public.call_logs (user_id, created_at desc);

-- cash / UPI a salesperson collected in person: counted only after an admin confirms it
create table if not exists public.cash_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete restrict,
  instalment_id uuid references public.instalments on delete set null,
  amount integer not null check (amount > 0),                -- paise
  method text not null check (method in ('cash', 'upi', 'bank', 'card', 'other')),
  reference text check (char_length(reference) <= 120),
  note text check (char_length(note) <= 300),
  logged_by uuid references public.profiles on delete set null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  payment_id uuid references public.payments on delete set null,
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists cash_logs_pending_idx on public.cash_logs (created_at) where status = 'pending';

-- big discounts on enrol links wait for a team lead / admin
alter table public.registration_links
  add column if not exists approval text check (approval in ('needed', 'approved', 'rejected')),
  add column if not exists approved_by uuid references public.profiles on delete set null;

alter table public.sales_targets enable row level security;
alter table public.incentive_payouts enable row level security;
alter table public.call_logs enable row level security;
alter table public.cash_logs enable row level security;

-- Operations: an Operations team role (portal /operations), purchase requests (anyone asks, Operations approves, Accounts buys and
-- records the expense), an internal issue desk (IT, facilities, equipment; Operations assigns and resolves), and a document
-- center (policies, forms and templates for the whole team or one department; Placements keeps each company's documents).
-- People only read here: the app checks each step and writes with the service key; recorded_by names who did it in the history.
-- (role::text comparisons, because a new enum value can't be used in the transaction that adds it.)
alter type public.app_role add value if not exists 'operations';

create or replace function public.is_team() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts', 'placement', 'operations') and not is_demo);
$$;
drop policy if exists "team profiles read" on public.profiles;
create policy "team profiles read" on public.profiles for select using (public.is_team() and role::text in ('admin', 'manager', 'counsellor', 'trainer', 'hr', 'accounts', 'placement', 'operations'));

create or replace function public.is_ops() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role::text in ('admin', 'operations') and not is_demo);
$$;
revoke execute on function public.is_ops() from public, anon;
grant execute on function public.is_ops() to authenticated;

-- new Operations team members land in the Operations department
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
      where name = case new.role::text when 'counsellor' then 'Sales' when 'trainer' then 'Academics' when 'manager' then 'Content' when 'hr' then 'HR'
        when 'accounts' then 'Finance' when 'placement' then 'Placements' when 'operations' then 'Operations' end;
    end if;
  end if;
  return new;
end $$;

-- Purchase requests. Bought = an expense is linked (deleting that expense puts it back to "approved, to buy").
create table if not exists public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles on delete cascade,
  department_id uuid references public.departments on delete set null,
  item text not null check (char_length(btrim(item)) between 1 and 200),
  details text check (char_length(details) <= 2000),
  quantity integer not null default 1 check (quantity between 1 and 10000),
  estimate integer not null check (estimate > 0),
  vendor_id uuid references public.vendors on delete set null,
  needed_by date,
  quote_path text check (char_length(quote_path) <= 300),
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 500),
  expense_id uuid references public.expenses on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists purchase_requests_status_idx on public.purchase_requests (status, created_at desc);
create index if not exists purchase_requests_by_idx on public.purchase_requests (requested_by, created_at desc);
alter table public.purchase_requests enable row level security;
drop policy if exists "purchase requests read" on public.purchase_requests;
create policy "purchase requests read" on public.purchase_requests for select using (requested_by = (select auth.uid()) or public.is_ops() or public.is_finance());
drop trigger if exists purchase_requests_history on public.purchase_requests;
create trigger purchase_requests_history after insert or update or delete on public.purchase_requests for each row execute function public.log_change();

-- Issues: anyone on the team reports one; Operations (or the person it's given to) works on it and resolves it.
create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  raised_by uuid not null references public.profiles on delete cascade,
  area text not null check (area in ('it', 'facilities', 'equipment', 'supplies', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  details text check (char_length(details) <= 2000),
  place text check (char_length(place) <= 120),
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  status text not null default 'open' check (status in ('open', 'doing', 'resolved')),
  assignee_id uuid references public.profiles on delete set null,
  resolution text check (char_length(resolution) <= 1000),
  resolved_at timestamptz,
  photo_path text check (char_length(photo_path) <= 300),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists issues_status_idx on public.issues (status, created_at desc);
alter table public.issues enable row level security;
drop policy if exists "issues read" on public.issues;
create policy "issues read" on public.issues for select using (raised_by = (select auth.uid()) or assignee_id = (select auth.uid()) or public.is_ops());
drop trigger if exists issues_history on public.issues;
create trigger issues_history after insert or update or delete on public.issues for each row execute function public.log_change();

-- Documents: for the whole team (no department), one department, or one company (Placements only).
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text check (char_length(description) <= 500),
  category text not null check (category in ('policy', 'form', 'template', 'guide', 'company', 'other')),
  department_id uuid references public.departments on delete cascade,
  company_id uuid references public.companies on delete cascade,
  path text not null check (char_length(path) <= 300),
  created_by uuid references public.profiles on delete set null,
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (department_id is null or company_id is null)
);
create index if not exists documents_company_idx on public.documents (company_id) where company_id is not null;
alter table public.documents enable row level security;
drop policy if exists "documents read" on public.documents;
create policy "documents read" on public.documents for select using (
  (company_id is null and public.is_team() and (department_id is null or public.is_ops() or public.is_hr()
    or department_id = (select p.department_id from public.profiles p where p.id = (select auth.uid()))))
  or (company_id is not null and public.is_placement()));
drop trigger if exists documents_history on public.documents;
create trigger documents_history after insert or update or delete on public.documents for each row execute function public.log_change();

-- Files go in the private work-files bucket: docs/<document id>/… (added by admins, HR, Operations and Placements),
-- purchases/<request id>/… and issues/<issue id>/… (anyone on the team). The app opens them with short signed links after its own checks.
drop policy if exists "work files docs add" on storage.objects;
create policy "work files docs add" on storage.objects for insert with check (
  bucket_id = 'work-files' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' and (
    ((storage.foldername(name))[1] = 'docs' and exists (select 1 from public.profiles where id = (select auth.uid())
      and role::text in ('admin', 'hr', 'operations', 'placement') and not is_demo))
    or ((storage.foldername(name))[1] in ('purchases', 'issues') and public.is_team())));

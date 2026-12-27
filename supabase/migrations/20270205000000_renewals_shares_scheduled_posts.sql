-- Other portals: a renewals list for Operations (domain, software, internet, insurance, rent… with reminders before
-- they're due), a record of student profiles sent to a company from Placements, and blog posts that go live later.

-- A. Renewals: what the company must renew and when. Operations and admins manage the list (through the server);
-- Operations, Accounts and admins can read it. every_months empty = a one-off date.
create table if not exists public.renewals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind text not null default 'software' check (kind in ('domain', 'software', 'internet', 'insurance', 'rent', 'licence', 'maintenance', 'other')),
  vendor_id uuid references public.vendors on delete set null,
  amount integer check (amount > 0),
  every_months smallint check (every_months between 1 and 60),
  due_on date not null,
  owner_id uuid references public.profiles on delete set null,
  note text check (char_length(note) <= 500),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists renewals_due_on_idx on public.renewals (due_on);
create index if not exists renewals_vendor_id_idx on public.renewals (vendor_id);
create index if not exists renewals_owner_id_idx on public.renewals (owner_id);
create index if not exists renewals_recorded_by_idx on public.renewals (recorded_by);
alter table public.renewals enable row level security;
drop policy if exists "renewals read" on public.renewals;
create policy "renewals read" on public.renewals for select to authenticated using (public.is_ops() or public.is_finance() or public.is_admin());
revoke insert, update, delete on public.renewals from anon, authenticated;
grant select on public.renewals to authenticated;
drop trigger if exists renewals_history on public.renewals;
create trigger renewals_history after insert or update or delete on public.renewals for each row execute function public.log_change();

-- B. Profiles sent to a company: which students, to whom, and until when the link works. The company opens a signed
-- link (read with the service key); Placements and admins can read the record.
create table if not exists public.profile_shares (
  id uuid primary key default gen_random_uuid(),
  opening_id uuid not null references public.openings on delete cascade,
  student_ids uuid[] not null check (cardinality(student_ids) between 1 and 50),
  sent_to text not null check (char_length(sent_to) between 3 and 200),
  message text check (char_length(message) <= 1000),
  expires_on date not null,
  sent_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists profile_shares_opening_id_idx on public.profile_shares (opening_id);
create index if not exists profile_shares_sent_by_idx on public.profile_shares (sent_by);
alter table public.profile_shares enable row level security;
drop policy if exists "profile shares read" on public.profile_shares;
create policy "profile shares read" on public.profile_shares for select to authenticated using (public.is_placement() or public.is_admin());
revoke insert, update, delete on public.profile_shares from anon, authenticated;
grant select on public.profile_shares to authenticated;

-- C. Scheduled blog posts: a published post shows on the website once its date and time (published_at) has come.
-- Editors still see it before then.
drop policy if exists "published posts readable" on public.posts;
create policy "published posts readable" on public.posts for select using ((published and (published_at is null or published_at <= now())) or public.is_content_reader());

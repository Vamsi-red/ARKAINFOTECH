-- Sales features: batches with seat limits, coupon / referral codes, sample lessons.

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  name text not null check (char_length(name) between 2 and 80),   -- e.g. "January weekend batch"
  starts_on date not null,
  schedule text not null default '',                               -- e.g. "Sat & Sun, 10am–1pm IST"
  seats integer check (seats is null or seats > 0),                -- null = unlimited
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index batches_course_idx on public.batches (course_id, starts_on);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,30}$'),
  description text not null default '',
  kind text not null check (kind in ('percent', 'amount')),
  value integer not null check (value > 0),                        -- percent (1-100) or whole rupees
  course_id uuid references public.courses on delete cascade,      -- null = any course
  referrer text,                                                    -- who the code belongs to (referral tracking)
  max_uses integer check (max_uses is null or max_uses > 0),
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);

alter table public.payments
  add column batch_id uuid references public.batches on delete set null,
  add column coupon_id uuid references public.coupons on delete set null,
  add column list_amount integer check (list_amount is null or list_amount > 0); -- paise before discount
alter table public.enrolments add column batch_id uuid references public.batches on delete set null;
alter table public.courses add column sample_url text;

-- seats already taken in a batch (readable by anyone so the site can show "12 seats left")
create or replace function public.seats_taken(b uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.enrolments where batch_id = b and status = 'active';
$$;

alter table public.batches enable row level security;
alter table public.coupons enable row level security;
create policy "published batches readable" on public.batches for select using (published or public.is_staff());
create policy "batches admin" on public.batches for all using (public.is_admin()) with check (public.is_admin());
-- coupons are checked on the server; only staff can list them
create policy "coupons staff read" on public.coupons for select using (public.is_staff());
create policy "coupons admin" on public.coupons for all using (public.is_admin()) with check (public.is_admin());

-- Offer popup (Admin → Website content → Offer popup). Edit text, code, end date and triggers there.
insert into public.site_content (key, value) values ('offer_popup', '{"enabled":"yes","eyebrow":"Special offer","title":"Save ₹1,000 on every course","subtitle":"Self-paced ₹4,500 · Mentor-led ₹6,500 — practical Data Science & DevOps training with live projects.","code":"","ends_at":"","button":"Claim the offer","scroll_percent":"45","delay_seconds":"25","show_again_days":"3"}')
on conflict (key) do nothing;

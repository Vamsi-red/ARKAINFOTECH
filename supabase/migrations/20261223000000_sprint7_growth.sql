-- Sprint 7: verified reviews, placements, referral codes, broadcasts + unsubscribes.

-- reviews collected from students land as unpublished testimonials, linked to a real enrolment
alter table public.testimonials
  add column rating int check (rating between 1 and 5),
  add column verified boolean not null default false,
  add column student_id uuid references public.profiles on delete set null,
  add column batch_label text check (char_length(batch_label) <= 80),
  add column consent boolean not null default false,
  add column source text not null default 'manual' check (source in ('manual', 'request'));
create unique index testimonials_one_per_student_course on public.testimonials (student_id, course_id) where student_id is not null;

create table public.placements (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.profiles on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  course_id uuid references public.courses on delete set null,
  company text not null check (char_length(company) between 1 and 120),
  role text not null default '' check (char_length(role) <= 120),
  kind text not null default 'job' check (kind in ('job', 'internship')),
  offer_date date,
  salary_band text check (char_length(salary_band) <= 40),
  linkedin_url text check (linkedin_url ~ '^https://'),
  public boolean not null default false, -- student agreed to be shown on the website
  created_at timestamptz not null default now()
);
alter table public.placements enable row level security;
create policy "placements admin" on public.placements for all using (public.is_admin()) with check (public.is_admin());
create policy "public placements readable" on public.placements for select using (public);
grant select on public.placements to anon, authenticated;
grant insert, update, delete on public.placements to authenticated;

-- a student's personal referral code is a coupon they own
alter table public.coupons add column referrer_id uuid unique references public.profiles on delete cascade;
create policy "own referral code" on public.coupons for select using (referrer_id = (select auth.uid()));
create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles on delete cascade,
  referred_id uuid not null references public.profiles on delete cascade,
  payment_id uuid not null unique references public.payments on delete cascade,
  reward integer not null check (reward >= 0), -- paise
  status text not null default 'pending' check (status in ('pending', 'paid')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.referrals enable row level security;
create policy "referrals admin" on public.referrals for all using (public.is_admin()) with check (public.is_admin());
create policy "own referrals" on public.referrals for select using (referrer_id = (select auth.uid()));
grant select, update on public.referrals to authenticated;

create table public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (char_length(subject) between 1 and 160),
  body text not null check (char_length(body) between 1 and 5000),
  segment jsonb not null default '{}',
  recipients int not null default 0,
  sent_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.broadcasts enable row level security;
create policy "broadcasts admin" on public.broadcasts for all using (public.is_admin()) with check (public.is_admin());
grant select, insert on public.broadcasts to authenticated;

-- people who clicked "unsubscribe" in a broadcast (server-only; no policies = no API access)
create table public.email_optouts (email text primary key check (email = lower(email)), created_at timestamptz not null default now());
alter table public.email_optouts enable row level security;

do $$ declare t text; begin
  foreach t in array array['placements','referrals','broadcasts'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_change()', t || '_history', t);
  end loop;
end $$;

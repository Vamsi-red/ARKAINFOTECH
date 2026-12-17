-- Part payments on registration links: the student pays any amount (at least min_amount) until
-- the link's fee is fully paid; course access unlocks only then. due_on = when the balance is due.
alter table public.registration_links
  add column if not exists min_amount integer check (min_amount is null or min_amount > 0), -- paise, before GST
  add column if not exists due_on date;

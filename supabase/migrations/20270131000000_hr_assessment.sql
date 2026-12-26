-- HR's own assessment on a performance review, after the manager's: a rating (1–5) and a note.
-- Written by HR through the server (service key); people read it on their own reviews like the rest of the review.
alter table public.reviews
  add column if not exists hr_rating smallint check (hr_rating between 1 and 5),
  add column if not exists hr_note text check (char_length(hr_note) <= 2000),
  add column if not exists hr_at timestamptz,
  add column if not exists hr_by uuid references public.profiles(id) on delete set null;

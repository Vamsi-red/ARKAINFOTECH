-- /enrol: the student types the fee agreed in counselling. Below the listed fee → paid but not enrolled
-- until admin / a team lead / the lead's salesperson approves it.
alter table public.payments add column if not exists fee_review text check (fee_review in ('needed', 'approved', 'rejected'));
create index if not exists payments_fee_review_idx on public.payments (created_at) where fee_review = 'needed';

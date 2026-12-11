-- Sprint 1: lead pipeline (owner, follow-up, sources), manual payments with receipts.

-- leads
alter table public.enquiries
  add column owner_id uuid references public.profiles on delete set null,
  add column next_follow_up date,
  add column channel text,           -- instagram, google, facebook, whatsapp, referral, direct, …
  add column utm_source text,
  add column utm_medium text,
  add column utm_campaign text,
  add column referrer text,
  add column landing_page text,
  add column student_id uuid references public.profiles on delete set null;
create index enquiries_follow_up_idx on public.enquiries (next_follow_up);
create index enquiries_owner_idx on public.enquiries (owner_id);

alter table public.profiles add column signup_channel text;

-- manual payments (UPI / cash / bank transfer taken outside Razorpay) + receipt numbers
alter table public.payments
  add column provider text not null default 'razorpay' check (provider in ('razorpay', 'manual')),
  add column reference text,         -- UTR / transaction id for manual payments
  add column notes text,
  add column recorded_by uuid references public.profiles on delete set null,
  add column receipt_no bigint unique;

create sequence if not exists public.receipt_seq start 1001;

create or replace function public.assign_receipt_no() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'paid' and new.receipt_no is null then
    new.receipt_no = nextval('public.receipt_seq');
  end if;
  return new;
end $$;
revoke execute on function public.assign_receipt_no() from public, anon, authenticated;
create trigger payments_receipt before insert or update on public.payments for each row execute function public.assign_receipt_no();

grant usage, select on sequence public.receipt_seq to service_role;

-- Lead record: more pipeline stages, a readable lead number, priority, expected fee, and meetings with a lead.
-- Stages are now New → (Assigned) → Contacted → Interested → Counselling → Follow-up → Payment pending → Converted (enrolled) / Lost (closed).
-- "Assigned" is a new lead that has an owner, so it needs no stage of its own.
-- New enum values can't be used in the same transaction, so nothing below sets them.
alter type public.enquiry_status add value if not exists 'counselling' after 'interested';
alter type public.enquiry_status add value if not exists 'follow_up' after 'counselling';
alter type public.enquiry_status add value if not exists 'payment_pending' after 'follow_up';

-- Lead number: L-1001, L-1002… in the order leads came in. Numbering existing leads isn't a change worth logging.
create sequence if not exists public.enquiries_lead_no_seq;
alter table public.enquiries add column if not exists lead_no bigint;
alter table public.enquiries disable trigger user;
update public.enquiries e set lead_no = x.n
  from (select id, 1000 + row_number() over (order by created_at, id) as n from public.enquiries) x
  where x.id = e.id and e.lead_no is null;
alter table public.enquiries enable trigger user;
select setval('public.enquiries_lead_no_seq', (select coalesce(max(lead_no), 1000) from public.enquiries));
alter table public.enquiries alter column lead_no set default nextval('public.enquiries_lead_no_seq'), alter column lead_no set not null;
alter sequence public.enquiries_lead_no_seq owned by public.enquiries.lead_no;
grant usage on sequence public.enquiries_lead_no_seq to anon, authenticated, service_role;
create unique index if not exists enquiries_lead_no_key on public.enquiries (lead_no);

-- Priority set by the salesperson, and the fee they expect (paise; empty = the course fee).
alter table public.enquiries add column if not exists priority text not null default 'normal' check (priority in ('high', 'normal', 'low'));
alter table public.enquiries add column if not exists expected_amount integer check (expected_amount >= 0);

-- A meeting can be with a lead (counselling, demo, campus visit). It shows on the lead and in My Work.
alter table public.meetings add column if not exists enquiry_id uuid references public.enquiries (id) on delete set null;
create index if not exists meetings_enquiry_idx on public.meetings (enquiry_id) where enquiry_id is not null;

-- Notifications: the bell in every staff portal. The app adds them (service key) alongside its emails and the daily job;
-- people read and mark their own. New or reassigned leads tell their owner from the database, so every way a lead
-- gets an owner (website forms, auto-assign, reassigning, the stale-lead sweep, imports) is covered.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 300),
  body text check (body is null or length(body) <= 1000),
  url text check (url is null or url ~ '^/([^/\\]|$)'), -- a page on this site only
  key text unique, -- daily alerts: the same alert is never added twice
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;
alter table public.notifications enable row level security;
drop policy if exists "notifications own" on public.notifications;
create policy "notifications own" on public.notifications for select using (user_id = (select auth.uid()));
drop policy if exists "notifications mark read" on public.notifications;
create policy "notifications mark read" on public.notifications for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify_lead_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) and new.owner_id is distinct from (select auth.uid()) then
    insert into public.notifications (user_id, title, body, url)
    select p.id, 'New lead: ' || left(new.name, 200), nullif(concat_ws(' · ', new.phone, new.course_label), ''),
      case when p.role::text = 'admin' then '/admin/enquiries/' else '/sales/enquiries/' end || new.id
    from public.profiles p where p.id = new.owner_id and p.role::text in ('admin', 'counsellor');
  end if;
  return new;
end $$;
drop trigger if exists enquiries_notify_owner on public.enquiries;
create trigger enquiries_notify_owner after insert or update of owner_id on public.enquiries for each row execute function public.notify_lead_owner();

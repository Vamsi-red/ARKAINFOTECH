-- Private settings (not readable by the public like site_content). First use: lead auto-assignment.
create table public.admin_settings (
  key text primary key check (char_length(key) <= 60),
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create trigger admin_settings_touch before update on public.admin_settings for each row execute function public.touch_updated_at();
alter table public.admin_settings enable row level security;
create policy "settings admin" on public.admin_settings for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.admin_settings to authenticated;

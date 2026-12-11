-- Data API access for the Supabase roles (same as Supabase's classic defaults).
-- Newer Supabase projects no longer grant these automatically. Row Level Security
-- (every table has it on) still decides which rows each person can read or change.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant execute on function public.is_admin(), public.is_staff(), public.is_editor(), public.is_content_reader(),
  public.is_enrolled(uuid), public.seats_taken(uuid) to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- Videos uploaded straight to Bunny Stream (it makes 240p–1080p copies and the player picks the one the connection can take).
-- A video resource can now be a Bunny video id instead of a link or a file.
alter table public.course_resources
  add column if not exists bunny_id text unique check (bunny_id ~ '^[0-9a-f-]{36}$');

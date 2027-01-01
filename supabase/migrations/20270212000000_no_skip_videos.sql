-- No skipping ahead in lesson videos on the first watch. lesson_progress.furthest = how far the student has really
-- played (the player reports it; the server accepts it at about real playback speed). A video lesson counts as watched
-- only when the server sees it played to the end, so students can no longer add their own "watched" ticks directly.
alter table public.lesson_progress add column if not exists furthest integer not null default 0 check (furthest between 0 and 86400);
update public.lesson_progress set furthest = position where furthest < position; -- where they'd got to so far counts as watched

drop policy if exists "lessons watched own add" on public.lessons_watched;

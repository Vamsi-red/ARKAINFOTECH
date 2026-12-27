-- Classes get Google Meet links instead of Zoom meetings: a Meet link is just the class link (meet_url), with no
-- meeting to keep track of, so the Zoom meeting column and its guard go. (No class had a Zoom meeting.)
drop trigger if exists class_sessions_zoom_guard on public.class_sessions;
drop function if exists public.guard_class_zoom();
alter table public.class_sessions drop column if exists zoom_id;

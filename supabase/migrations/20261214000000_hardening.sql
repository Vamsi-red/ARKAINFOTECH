-- Security advisor fixes before launch.

-- Trigger-only functions must not be callable through the API (/rest/v1/rpc/...).
revoke execute on function public.guard_profile_role() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Fixed search_path for the updated_at trigger.
alter function public.touch_updated_at() set search_path = '';

-- Note: is_admin / is_staff / is_editor / is_content_reader / is_enrolled / seats_taken stay
-- executable on purpose: RLS policies call them as the visitor, and they only reveal facts
-- about the caller (or public seat counts).

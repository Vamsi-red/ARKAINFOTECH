-- Publishing approval for courses and blog posts: a content manager sends a draft for approval,
-- an admin approves (it goes live) or sends it back with a note. Only admins can make something live.
alter table public.courses
  add column if not exists review_at timestamptz,                                              -- sent for approval at (null = not waiting)
  add column if not exists review_by uuid references public.profiles (id) on delete set null,  -- who sent it
  add column if not exists review_note text check (char_length(review_note) <= 500);           -- an admin's note when sending it back
alter table public.posts
  add column if not exists review_at timestamptz,
  add column if not exists review_by uuid references public.profiles (id) on delete set null,
  add column if not exists review_note text check (char_length(review_note) <= 500);

-- Turning a draft live needs an admin (or the service role); going live clears the approval request and note.
create or replace function public.guard_publish() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.published and (tg_op = 'INSERT' or not old.published) then
    if (select auth.uid()) is not null and not public.is_admin() then
      raise exception 'Only an admin can publish. Send it for approval instead.' using errcode = '42501';
    end if;
    new.review_at := null; new.review_by := null; new.review_note := null;
  end if;
  return new;
end $$;
drop trigger if exists courses_guard_publish on public.courses;
create trigger courses_guard_publish before insert or update on public.courses for each row execute function public.guard_publish();
drop trigger if exists posts_guard_publish on public.posts;
create trigger posts_guard_publish before insert or update on public.posts for each row execute function public.guard_publish();

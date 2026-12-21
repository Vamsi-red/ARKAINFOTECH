-- Each track (domain) belongs to a branch, used to group domains on the registration form.
-- Existing tracks (Data Science, DevOps, …) are CSE / IT. Allowed values: src/lib/branches.ts.
alter table public.tracks add column if not exists branch text not null default 'CSE / IT';

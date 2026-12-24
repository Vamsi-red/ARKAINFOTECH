-- Batch moves: a record each time a student is put into, moved between or taken out of a batch,
-- whichever screen did it (student page, batch allocation, cash payment). Filled by a trigger on enrolments.
create table if not exists public.batch_moves (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  from_batch uuid references public.batches on delete set null,
  to_batch uuid references public.batches on delete set null,
  moved_by uuid references public.profiles on delete set null,
  at timestamptz not null default now()
);
create index if not exists batch_moves_student_idx on public.batch_moves (student_id, at);

alter table public.batch_moves enable row level security;
drop policy if exists "batch moves read" on public.batch_moves;
create policy "batch moves read" on public.batch_moves for select using (public.is_admin());
grant select on public.batch_moves to authenticated;

create or replace function public.record_batch_move() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' and new.batch_id is not null) or (tg_op = 'UPDATE' and new.batch_id is distinct from old.batch_id) then
    insert into public.batch_moves (enrolment_id, student_id, from_batch, to_batch, moved_by)
    values (new.id, new.student_id, case when tg_op = 'UPDATE' then old.batch_id end, new.batch_id, auth.uid());
  end if;
  return null;
end $$;

drop trigger if exists enrolments_batch_moves on public.enrolments;
create trigger enrolments_batch_moves after insert or update of batch_id on public.enrolments
  for each row execute function public.record_batch_move();

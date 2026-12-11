-- Sprint 3: change history. One trigger records who changed what on the tables the team edits.
create table public.change_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles on delete set null,
  actor_name text,
  table_name text not null,
  row_id text,
  action text not null check (action in ('insert', 'update', 'delete')),
  label text,
  changed text[] not null default '{}'
);
create index change_log_at_idx on public.change_log (at desc);
create index change_log_table_idx on public.change_log (table_name, at desc);
alter table public.change_log enable row level security;
create policy "history admin read" on public.change_log for select using (public.is_admin());
grant select on public.change_log to authenticated;

create or replace function public.log_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  who uuid := coalesce(auth.uid(), (r->>'recorded_by')::uuid);
  cols text[];
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into cols from jsonb_object_keys(n) k
      where k not in ('updated_at') and (o->k) is distinct from (n->k);
    if cols = '{}' then return null; end if;
  end if;
  insert into public.change_log (actor_id, actor_name, table_name, row_id, action, label, changed)
  values (who, (select coalesce(nullif(full_name, ''), email) from public.profiles where id = who), tg_table_name,
    coalesce(r->>'id', r->>'slug', r->>'key'), lower(tg_op),
    left(coalesce(r->>'title', r->>'name', r->>'full_name', r->>'code', r->>'key', r->>'slug', r->>'receipt_no'), 120), coalesce(cols, '{}'));
  return null;
end $$;
revoke execute on function public.log_change() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['courses','tracks','batches','coupons','posts','trainers','testimonials','site_content','course_resources','payments','enrolments','profiles','enquiries'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_change()', t || '_history', t);
  end loop;
end $$;

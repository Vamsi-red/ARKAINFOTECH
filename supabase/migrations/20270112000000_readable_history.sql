-- Change history keeps the old and new value of each changed field, so it reads "assigned to Kiran", not "owner_id".
-- Short values only: long text (a blog body, a syllabus) is still listed by name but its values are left out.
alter table public.change_log add column if not exists diff jsonb;
create index if not exists change_log_actor_idx on public.change_log (actor_id, id);

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  who uuid := coalesce(auth.uid(), (r->>'recorded_by')::uuid);
  cols text[];
  d jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}'),
           jsonb_object_agg(k, jsonb_build_array(o->k, n->k)) filter (where length(coalesce(o->>k, '')) <= 200 and length(coalesce(n->>k, '')) <= 200)
      into cols, d from jsonb_object_keys(n) k
      where k not in ('updated_at') and (o->k) is distinct from (n->k);
    if cols = '{}' then return null; end if;
  end if;
  insert into public.change_log (actor_id, actor_name, table_name, row_id, action, label, changed, diff)
  values (who, (select coalesce(nullif(full_name, ''), email) from public.profiles where id = who), tg_table_name,
    coalesce(r->>'id', r->>'slug', r->>'key'), lower(tg_op),
    left(coalesce(r->>'title', r->>'name', r->>'full_name', r->>'code', r->>'key', r->>'slug', r->>'receipt_no'), 120), coalesce(cols, '{}'), d);
  return null;
end $$;

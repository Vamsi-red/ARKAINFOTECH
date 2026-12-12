-- Sprint 4: WhatsApp message templates and fee instalments.
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  body text not null check (char_length(body) between 1 and 1000),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger message_templates_touch before update on public.message_templates for each row execute function public.touch_updated_at();
alter table public.message_templates enable row level security;
create policy "templates admin" on public.message_templates for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.message_templates to authenticated;

insert into public.message_templates (name, body, sort_order) values
  ('First reply', 'Hi {name}, this is Arka Infotech. Thanks for your interest in {course}! When is a good time to talk about the course, batch timings and fees?', 1),
  ('Fee details', 'Hi {name}, the fee for {course} is {fee}. You can pay online here: {link} or by UPI/bank transfer. Shall I reserve a seat in the next batch?', 2),
  ('Batch starting', 'Hi {name}, the next {course} batch starts on {batch}. Seats are limited. Would you like me to book one for you?', 3),
  ('Payment reminder', 'Hi {name}, a friendly reminder that your {course} instalment of {due_amount} is due on {due_date}. Reply here once paid and we will send your receipt. Thank you!', 4);

create table public.instalments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles on delete cascade,
  course_id uuid not null references public.courses on delete restrict,
  amount integer not null check (amount > 0), -- paise
  due_on date not null,
  payment_id uuid references public.payments on delete set null,
  note text check (char_length(note) <= 200),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index instalments_open_idx on public.instalments (due_on) where payment_id is null;
create index instalments_student_idx on public.instalments (student_id);
alter table public.instalments enable row level security;
create policy "instalments admin" on public.instalments for all using (public.is_admin()) with check (public.is_admin());
create policy "own instalments" on public.instalments for select using (student_id = (select auth.uid()));
grant select, insert, update, delete on public.instalments to authenticated;

create trigger message_templates_history after insert or update or delete on public.message_templates for each row execute function public.log_change();
create trigger instalments_history after insert or update or delete on public.instalments for each row execute function public.log_change();

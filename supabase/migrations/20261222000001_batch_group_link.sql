-- WhatsApp (or Telegram) group link per batch, shown to its students and trainer.
alter table public.batches add column group_url text check (group_url ~ '^https://');

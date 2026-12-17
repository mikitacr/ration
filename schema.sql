begin;

create table if not exists public.ration_records (
  user_id uuid not null references auth.users (id) on delete cascade,
  record_id text not null check (record_id ~ '^(product|entry|settings):[a-zA-Z0-9_-]{1,80}$'),
  payload jsonb check (payload is null or (
    jsonb_typeof(payload) = 'object' and pg_column_size(payload) < 32768
  )),
  primary key (user_id, record_id)
);

alter table public.ration_records enable row level security;
revoke all on public.ration_records from public, anon, authenticated;
grant select, insert, update on public.ration_records to authenticated;

drop policy if exists ration_select_own on public.ration_records;
create policy ration_select_own on public.ration_records
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists ration_insert_own on public.ration_records;
create policy ration_insert_own on public.ration_records
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists ration_update_own on public.ration_records;
create policy ration_update_own on public.ration_records
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;

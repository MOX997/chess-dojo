-- Luffy Chess: optional cross-device sync. Run once in the Supabase SQL editor.
create table if not exists public.dojo_records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb       not null,
  updated_at bigint      not null,
  server_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, tbl, id)
);

create index if not exists dojo_records_changes on public.dojo_records (user_id, server_at);

alter table public.dojo_records enable row level security;

revoke all on table public.dojo_records from public, anon;
grant select, insert, update, delete on table public.dojo_records to authenticated;

drop policy if exists "dojo own rows" on public.dojo_records;
create policy "dojo own rows" on public.dojo_records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Last write wins: an older copy never replaces a newer one.
create or replace function public.dojo_push(records jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.dojo_records (user_id, tbl, id, data, updated_at, server_at)
  select (select auth.uid()), r ->> 'tbl', r ->> 'id', r -> 'data', (r ->> 'updated_at')::bigint, clock_timestamp()
  from jsonb_array_elements(records) as r
  on conflict (user_id, tbl, id) do update
    set data = excluded.data, updated_at = excluded.updated_at, server_at = excluded.server_at
    where public.dojo_records.updated_at < excluded.updated_at;
$$;

revoke all on function public.dojo_push(jsonb) from public, anon;
grant execute on function public.dojo_push(jsonb) to authenticated;

create table public.journal_habit_records (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  journal_date date not null,
  page jsonb,
  client_version bigint not null default 0,
  primary key (owner_id, id),
  check (page is null or coalesce(
    jsonb_typeof(page) = 'object' and page->>'ownerId' = owner_id::text
    and page->>'id' = id::text and page->>'date' = journal_date::text
    and page->>'kind' in ('definition','completion') and octet_length(page::text) <= 262144,
    false
  ))
);

alter table public.journal_habit_records enable row level security;
revoke all on public.journal_habit_records from anon, authenticated;
grant select, insert on public.journal_habit_records to authenticated;
create policy habit_records_read on public.journal_habit_records
  for select to authenticated using (owner_id = (select auth.uid()));
create policy habit_records_import on public.journal_habit_records
  for insert to authenticated with check (owner_id = (select auth.uid()) and client_version = 0 and page is not null);

create function public.write_journal_habit_record(expected_owner uuid, page_id uuid, page_date date, page_value jsonb, version bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from expected_owner
    or version <= 0 or version > extract(epoch from now() + interval '10 minutes') * 1000 then
    raise exception 'Invalid habit update' using errcode = '22023';
  end if;
  insert into public.journal_habit_records(owner_id,id,journal_date,page,client_version)
  values (auth.uid(),page_id,page_date,page_value,version)
  on conflict (owner_id,id) do update set
    journal_date = excluded.journal_date, page = excluded.page, client_version = excluded.client_version
  where journal_habit_records.page is not null and journal_habit_records.client_version < excluded.client_version;
end;
$$;
revoke all on function public.write_journal_habit_record(uuid,uuid,date,jsonb,bigint) from public, anon;
grant execute on function public.write_journal_habit_record(uuid,uuid,date,jsonb,bigint) to authenticated;

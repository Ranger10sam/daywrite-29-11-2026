create table public.journal_cloud_pages (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  journal_date date not null,
  page jsonb,
  client_version bigint not null default 0,
  primary key (owner_id, id),
  check (page is null or coalesce(jsonb_typeof(page) = 'object' and page->>'ownerId' = owner_id::text and page->>'id' = id::text and page->>'date' = journal_date::text, false))
);
create index journal_cloud_pages_day on public.journal_cloud_pages (owner_id, journal_date);
create table public.journal_cloud_profile (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  onboarded boolean not null default false,
  timezone text not null default 'UTC' check (length(timezone) <= 100),
  recap_email boolean not null default false
);
create table public.journal_push_targets (
  owner_id uuid not null references auth.users(id) on delete cascade,
  token text not null check (length(token) between 20 and 4096),
  primary key (owner_id, token),
  unique (token)
);
create table public.journal_integration_tests (
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  last_at timestamptz not null default now(),
  primary key(owner_id, kind)
);
create table public.journal_email_deliveries (
  owner_id uuid not null references auth.users(id) on delete cascade,
  journal_date date not null,
  claimed_at timestamptz not null default now(),
  delivered_at timestamptz,
  primary key(owner_id, journal_date)
);

alter table public.journal_cloud_pages enable row level security;
alter table public.journal_cloud_profile enable row level security;
alter table public.journal_push_targets enable row level security;
alter table public.journal_email_deliveries enable row level security;
alter table public.journal_integration_tests enable row level security;
revoke all on public.journal_cloud_pages, public.journal_cloud_profile, public.journal_push_targets, public.journal_email_deliveries from anon, authenticated;
grant select, insert on public.journal_cloud_pages to authenticated;
grant select, insert, update on public.journal_cloud_profile to authenticated;

grant all on public.journal_cloud_pages, public.journal_cloud_profile, public.journal_push_targets, public.journal_email_deliveries to service_role;
grant all on public.journal_integration_tests to service_role;
create policy journal_pages_read on public.journal_cloud_pages for select to authenticated using (owner_id = (select auth.uid()));
create policy journal_pages_import on public.journal_cloud_pages for insert to authenticated with check (owner_id = (select auth.uid()) and client_version = 0 and page is not null);
create policy journal_profile_owner on public.journal_cloud_profile for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy journal_push_owner on public.journal_push_targets for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Versioned writes keep stale requests from overwriting newer pages or undoing a delete.
create function public.write_journal_cloud_page(expected_owner uuid, page_id uuid, page_date date, page_value jsonb, version bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from expected_owner or version <= 0 or version > extract(epoch from now() + interval '10 minutes') * 1000 then
    raise exception 'Invalid journal update' using errcode = '22023';
  end if;
  insert into public.journal_cloud_pages(owner_id,id,journal_date,page,client_version)
  values (auth.uid(),page_id,page_date,page_value,version)
  on conflict (owner_id,id) do update set
    journal_date = excluded.journal_date, page = excluded.page, client_version = excluded.client_version
  where journal_cloud_pages.page is not null and
    (excluded.page is null or journal_cloud_pages.client_version < excluded.client_version);
end;
$$;
revoke all on function public.write_journal_cloud_page(uuid,uuid,date,jsonb,bigint) from public, anon;
grant execute on function public.write_journal_cloud_page(uuid,uuid,date,jsonb,bigint) to authenticated;

create function public.claim_journal_test(target uuid, test_kind text)
returns boolean language sql set search_path = '' as $$
  with claimed as (
    insert into public.journal_integration_tests(owner_id,kind) values(target,test_kind)
    on conflict(owner_id,kind) do update set last_at=now()
    where journal_integration_tests.last_at < now() - interval '1 minute'
    returning 1
  ) select exists(select 1 from claimed)
$$;
revoke all on function public.claim_journal_test(uuid,text) from public, anon, authenticated;
grant execute on function public.claim_journal_test(uuid,text) to service_role;

create function public.claim_journal_recaps()
returns table(owner_id uuid, journal_date date, timezone text)
language sql set search_path = '' as $$
  with candidates as (
    select p.owner_id, (now() at time zone tz.name)::date - 1 as day, tz.name as timezone
    from public.journal_cloud_profile p
    join pg_catalog.pg_timezone_names tz on tz.name = p.timezone
    where p.recap_email
  ), eligible as (
    select c.* from candidates c
    where exists(select 1 from public.journal_cloud_pages p where p.owner_id=c.owner_id and p.journal_date=c.day and p.page is not null)
      and not exists(select 1 from public.journal_email_deliveries d where d.owner_id=c.owner_id and d.journal_date=c.day
       and (d.delivered_at is not null or d.claimed_at > now() - interval '20 minutes'))
    order by c.owner_id limit 5
  ), claimed as (
    insert into public.journal_email_deliveries as d(owner_id,journal_date)
    select e.owner_id,e.day from eligible e
    on conflict on constraint journal_email_deliveries_pkey do update set claimed_at=now()
    where d.delivered_at is null and d.claimed_at <= now() - interval '20 minutes'
    returning d.owner_id,d.journal_date
  )
  select c.owner_id,c.journal_date,e.timezone from claimed c join eligible e on e.owner_id=c.owner_id and e.day=c.journal_date
$$;
revoke all on function public.claim_journal_recaps() from public, anon, authenticated;
grant execute on function public.claim_journal_recaps() to service_role;

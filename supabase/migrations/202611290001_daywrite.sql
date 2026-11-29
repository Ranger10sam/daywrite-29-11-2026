-- Private records are synchronized through an optimistic, idempotent RPC.
-- JSON data mirrors the validated offline model; ownership/version fields are server-owned.
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 100),
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['journeys','user_preferences','mission_occurrences','progress_entries','journey_notes','plan_revisions'] loop
    execute format('create table public.%I (
      id uuid primary key,
      owner_id uuid not null references auth.users(id) on delete cascade,
      journey_id uuid,
      data jsonb not null check (jsonb_typeof(data) = ''object'' and octet_length(data::text) <= 131072),
      version bigint not null default 1 check (version > 0),
      updated_at timestamptz not null default clock_timestamp(),
      deleted_at timestamptz,
      unique (id, owner_id)
    )', t);
    execute format('create index %I on public.%I (owner_id, updated_at, id)', t || '_sync_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy owner_read on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['mission_occurrences','progress_entries','journey_notes','plan_revisions'] loop
    execute format('alter table public.%I alter column journey_id set not null', t);
    execute format('alter table public.%I add constraint %I foreign key (journey_id,owner_id) references public.journeys(id,owner_id) on delete cascade', t, t || '_owned_journey_fk');
  end loop;
end $$;

create unique index one_preferences_per_user on public.user_preferences(owner_id);
create table public.sync_changes (
  sequence bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  entity text not null,
  record_id uuid not null,
  record jsonb not null
);
create index sync_changes_owner_cursor on public.sync_changes(owner_id,sequence);
alter table public.sync_changes enable row level security;
revoke all on public.sync_changes from anon,authenticated;
alter table public.journeys add constraint journey_title_valid check (
  data ? 'title' and jsonb_typeof(data->'title') = 'string' and length(data->>'title') between 1 and 160
);
alter table public.journeys add constraint journey_status_valid check (
  data ? 'status' and data->>'status' in ('active','paused','completed','archived')
);
alter table public.progress_entries add constraint bounded_progress check (
  data ?& array['value','minutes'] and jsonb_typeof(data->'value') = 'number' and (data->>'value')::numeric between -1000000000 and 1000000000
  and jsonb_typeof(data->'minutes') = 'number' and (data->>'minutes')::numeric between 0 and 1440
);
alter table public.journey_notes add constraint note_size check (
  data ? 'text' and jsonb_typeof(data->'text') = 'string' and length(data->>'text') <= 20000
);

-- Milestones, recurrence rules, planned breaks and metrics are nested, versioned
-- within journeys. Keeping them atomic prevents partially applied plan changes.
create table public.user_entitlements (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  entitlement text not null default 'pro' check (entitlement = 'pro'),
  active boolean not null default false,
  expires_at timestamptz,
  product_id text,
  environment text not null check (environment in ('PRODUCTION','SANDBOX')),
  verified_at timestamptz not null default now(),
  provider text not null default 'revenuecat' check (provider = 'revenuecat')
);
-- Deliberately not exposed to clients. The owner may enable real Play sandbox
-- entitlements only in an explicitly isolated development project.
create table public.runtime_settings (
  id integer primary key default 1 check (id = 1),
  environment text not null default 'production' check (environment in ('production','development')),
  allow_sandbox boolean not null default false
);
insert into public.runtime_settings(id) values(1);
alter table public.runtime_settings enable row level security;
revoke all on public.runtime_settings from public,anon,authenticated,service_role;
grant select on public.runtime_settings to service_role;
grant update(environment,allow_sandbox) on public.runtime_settings to service_role;
create table public.sync_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key(owner_id, operation_id)
);
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,
  request_hash text not null,
  reserved_tokens integer not null check (reserved_tokens between 1 and 12000),
  day date not null default (now() at time zone 'UTC')::date,
  created_at timestamptz not null default now()
);
create index ai_daily_usage on public.ai_usage(day,owner_id,feature);
create table public.ai_cache (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_hash text not null,
  response jsonb not null,
  expires_at timestamptz not null,
  primary key(owner_id,request_hash)
);
create table public.billing_events (
  event_id text primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  received_at timestamptz not null default now()
);
create table public.request_limits (
  owner_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,
  window_start timestamptz not null,
  request_count integer not null default 1,
  primary key(owner_id,feature,window_start)
);

alter table public.profiles enable row level security;
alter table public.user_entitlements enable row level security;
alter table public.sync_receipts enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_cache enable row level security;
alter table public.billing_events enable row level security;
alter table public.request_limits enable row level security;
create policy profiles_owner_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_owner_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy entitlements_owner_read on public.user_entitlements for select to authenticated using (owner_id = (select auth.uid()));
create policy usage_owner_read on public.ai_usage for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.profiles,public.user_entitlements,public.sync_receipts,public.ai_usage,public.ai_cache,public.billing_events from anon,authenticated;
revoke all on public.request_limits from anon,authenticated;
grant select on public.profiles,public.user_entitlements,public.ai_usage to authenticated;
grant update(display_name) on public.profiles to authenticated;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id) values(new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
revoke all on function public.handle_new_user() from public,anon,authenticated;

create function public.has_pro(p_owner uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.user_entitlements
    where owner_id = p_owner and active and (environment = 'PRODUCTION' or environment = 'SANDBOX' and exists(
      select 1 from public.runtime_settings s where s.id=1 and s.environment='development' and s.allow_sandbox
    ))
      and expires_at > now() and verified_at > now() - interval '30 days');
$$;
revoke all on function public.has_pro(uuid) from public,anon,authenticated;

create function public.current_pro_access() returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and public.has_pro(auth.uid());
$$;
revoke all on function public.current_pro_access() from public,anon;
grant execute on function public.current_pro_access() to authenticated;

create function public.apply_sync_operation(p_op jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  entity text := p_op->>'entity';
  rid uuid := (p_op->>'recordId')::uuid;
  oid uuid := (p_op->>'id')::uuid;
  base bigint := (p_op->>'baseVersion')::bigint;
  payload jsonb := p_op->'payload';
  existing record;
  result jsonb;
  parent uuid;
  selected_ids jsonb;
  active_count integer;
  stamp timestamptz := clock_timestamp();
begin
  if uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not (p_op ?& array['id','entity','recordId','baseVersion','kind','payload'])
    or entity is null or entity not in ('journeys','user_preferences','mission_occurrences','progress_entries','journey_notes','plan_revisions')
    or p_op->>'kind' is null or p_op->>'kind' not in ('upsert','delete') or base is null or base < 0
    or jsonb_typeof(payload) <> 'object' or octet_length(payload::text) > 131072
    then raise exception 'Invalid operation' using errcode = '22023'; end if;
  -- Serialize mutations per owner, including free-plan limit checks.
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  select r.result into result from public.sync_receipts r where r.owner_id=uid and r.operation_id=oid;
  if found then return jsonb_build_object('id',oid,'status','duplicate','record',result->'record'); end if;
  execute format('select * from public.%I where id=$1 for update',entity) into existing using rid;
  if existing.id is not null then
    if existing.owner_id <> uid then raise exception 'Record unavailable' using errcode='42501'; end if;
    if existing.version <> base then
      return jsonb_build_object('id',oid,'status','conflict','record',to_jsonb(existing));
    end if;
    if entity in ('progress_entries','plan_revisions') then
      -- Ledger/history are append-only. Repeating a record ID cannot alter completed work.
      if p_op->>'kind' <> 'delete' and existing.data = payload then
        result := jsonb_build_object('id',oid,'status','duplicate','record',to_jsonb(existing));
        insert into public.sync_receipts values(uid,oid,result,now());
        return result;
      end if;
      raise exception 'History is immutable' using errcode='42501';
    end if;
  elsif base <> 0 or p_op->>'kind' = 'delete' then
    return jsonb_build_object('id',oid,'status','conflict','record',null);
  end if;
  if entity in ('mission_occurrences','progress_entries','journey_notes','plan_revisions') then
    parent := (payload->>'journeyId')::uuid;
    if not exists(select 1 from public.journeys where id=parent and owner_id=uid and deleted_at is null) then
      raise exception 'Journey unavailable' using errcode='42501';
    end if;
  end if;
  if entity = 'user_preferences' then
    if jsonb_typeof(payload->'freeEditableJourneyIds') is distinct from 'array'
      or jsonb_array_length(payload->'freeEditableJourneyIds') > 4 then
      raise exception 'Select at most four editable journeys' using errcode='22023';
    end if;
    if exists(select 1 from jsonb_array_elements_text(payload->'freeEditableJourneyIds') selected(id)
      where not exists(select 1 from public.journeys j where j.id::text=selected.id and j.owner_id=uid and j.deleted_at is null))
      then raise exception 'Editable journey unavailable' using errcode='42501'; end if;
  end if;
  -- Downgrades retain every record. Above four active journeys, editing is scoped
  -- to the user's explicit Free selection; archiving/viewing/export remain available.
  select count(*) into active_count from public.journeys where owner_id=uid and deleted_at is null and data->>'status'='active';
  if active_count > 4 and not public.has_pro(uid) and entity <> 'user_preferences' and p_op->>'kind' <> 'delete' then
    select data->'freeEditableJourneyIds' into selected_ids from public.user_preferences where owner_id=uid and deleted_at is null;
    if entity = 'journeys' and payload->>'status'='active' and not coalesce(selected_ids ? rid::text,false)
      or entity <> 'journeys' and not coalesce(selected_ids ? parent::text,false)
    then raise exception 'Select up to four journeys for Free editing' using errcode='P0001'; end if;
  end if;
  if entity = 'journeys' and payload->>'status' = 'active' and p_op->>'kind' <> 'delete'
     and (existing.id is null or existing.data->>'status' <> 'active' or existing.deleted_at is not null)
     and not public.has_pro(uid)
     and (select count(*) from public.journeys where owner_id=uid and deleted_at is null and data->>'status'='active') >= 4
  then raise exception 'Free plan supports four active journeys' using errcode='P0001'; end if;
  if entity <> 'user_preferences' and (payload->>'id') is distinct from rid::text then
    raise exception 'Record identity mismatch' using errcode='22023';
  end if;
  if entity = 'journeys' and (payload->>'ownerId') is distinct from uid::text then
    raise exception 'Owner mismatch' using errcode='42501';
  end if;
  execute format('insert into public.%I (id,owner_id,journey_id,data,version,updated_at,deleted_at)
    values ($1,$2,$3,$4,$5,$6,$7)
    on conflict(id) do update set journey_id=excluded.journey_id,data=excluded.data,
      version=excluded.version,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at
    returning to_jsonb(%I.*)',entity,entity)
    into result using rid,uid,parent,payload,coalesce(existing.version,0)+1,stamp,
      case when p_op->>'kind'='delete' then stamp else null end;
  insert into public.sync_changes(owner_id,entity,record_id,record) values(uid,entity,rid,result);
  result := jsonb_build_object('id',oid,'status','applied','record',result);
  insert into public.sync_receipts values(uid,oid,result,now());
  return result;
end $$;
revoke all on function public.apply_sync_operation(jsonb) from public,anon;
grant execute on function public.apply_sync_operation(jsonb) to authenticated;

create function public.pull_sync_changes(p_cursor bigint default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); changes jsonb; new_cursor bigint;
begin
  if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_cursor < 0 then raise exception 'Invalid cursor'; end if;
  -- Same owner lock as writes: no transaction with an earlier sequence can commit
  -- after this cursor is returned. Page by monotonic sequence, never device time.
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  with page as materialized (
    select * from public.sync_changes where owner_id=uid and sequence>p_cursor order by sequence limit 250
  ), records as (
    -- Supply current owned parents for a page that contains only child changes.
    -- Supplemental snapshots do not advance the raw event cursor.
    select 0 as ordering,0::bigint as sequence,'journeys'::text as entity,to_jsonb(j.*) as record
      from public.journeys j where j.owner_id=uid and j.deleted_at is null
      and exists(select 1 from page c where c.record->>'journey_id'=j.id::text)
      and not exists(select 1 from page c where c.entity='journeys' and c.record_id=j.id)
    union all
    select 1,c.sequence,c.entity,c.record from page c
      where c.entity in ('journeys','user_preferences') or exists(
        select 1 from public.journeys j where j.id::text=c.record->>'journey_id' and j.owner_id=uid and j.deleted_at is null
      )
  )
  select coalesce(jsonb_agg(jsonb_build_object('entity',r.entity,'record',r.record) order by r.ordering,r.sequence),'[]'::jsonb),
    coalesce((select max(sequence) from page),p_cursor)
    into changes,new_cursor from records r;
  return jsonb_build_object('changes',changes,'cursor',new_cursor::text,'hasMore',
    exists(select 1 from public.sync_changes where owner_id=uid and sequence>new_cursor));
end $$;
revoke all on function public.pull_sync_changes(bigint) from public,anon;
grant execute on function public.pull_sync_changes(bigint) to authenticated;

-- Called only after JWT verification by the trusted AI gateway. One lock protects
-- both user quotas and a global, UTC-day token reservation budget.
create function public.reserve_ai_request(p_owner uuid,p_feature text,p_hash text,p_tokens integer,p_global_budget integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare daily_limit integer; feature_limit integer; d date := (now() at time zone 'UTC')::date;
begin
  if p_tokens not between 1 and 12000 or p_global_budget not between 1 and 10000000 then raise exception 'Invalid budget'; end if;
  if p_feature not in ('plan-journey','refresh-missions','analyze-progress','suggest-adaptation','rescue-journey','generate-insight') then raise exception 'Invalid feature'; end if;
  perform pg_advisory_xact_lock(928634011);
  daily_limit := case when public.has_pro(p_owner) then 30 else 4 end;
  feature_limit := case when public.has_pro(p_owner) then 12 else 2 end;
  if (select count(*) from public.ai_usage where owner_id=p_owner and day=d) >= daily_limit
     or (select count(*) from public.ai_usage where owner_id=p_owner and day=d and feature=p_feature) >= feature_limit
     or (select coalesce(sum(reserved_tokens),0) from public.ai_usage where day=d) + p_tokens > p_global_budget
  then return false; end if;
  insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens,day) values(p_owner,p_feature,p_hash,p_tokens,d);
  return true;
end $$;
revoke all on function public.reserve_ai_request(uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.reserve_ai_request(uuid,text,text,integer,integer) to service_role;

-- Billing webhook serializes verification timestamps. Secrets and event payloads
-- are never exposed to users; duplicate delivery is safe.
create function public.apply_verified_entitlement(p_event text,p_owner uuid,p_active boolean,p_expires timestamptz,p_product text,p_environment text,p_verified timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
  if exists(select 1 from public.billing_events where event_id=p_event) then return false; end if;
  insert into public.user_entitlements(owner_id,active,expires_at,product_id,environment,verified_at)
    values(p_owner,p_active,p_expires,p_product,p_environment,p_verified)
    on conflict(owner_id) do update set active=excluded.active,expires_at=excluded.expires_at,
      product_id=excluded.product_id,environment=excluded.environment,verified_at=excluded.verified_at
      where public.user_entitlements.verified_at <= excluded.verified_at;
  insert into public.billing_events(event_id,owner_id) values(p_event,p_owner);
  return true;
end $$;
revoke all on function public.apply_verified_entitlement(text,uuid,boolean,timestamptz,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_verified_entitlement(text,uuid,boolean,timestamptz,text,text,timestamptz) to service_role;

create function public.reserve_billing_refresh(p_owner uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare requests integer; bucket timestamptz := date_trunc('minute',now());
begin
  insert into public.request_limits(owner_id,feature,window_start) values(p_owner,'billing_refresh',bucket)
  on conflict(owner_id,feature,window_start) do update set request_count=public.request_limits.request_count+1
  returning request_count into requests;
  return requests <= 5;
end $$;
revoke all on function public.reserve_billing_refresh(uuid) from public,anon,authenticated;
grant execute on function public.reserve_billing_refresh(uuid) to service_role;

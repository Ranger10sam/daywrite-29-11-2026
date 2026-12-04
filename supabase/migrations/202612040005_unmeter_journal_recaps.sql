create or replace function public.reserve_journal_ai(p_owner uuid,p_feature text,p_hash text,p_tokens integer,p_global_budget integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  d date := (now() at time zone 'UTC')::date;
  allowance record;
  reservation uuid;
begin
  if p_feature is null or p_feature not in ('journal-moment','journal-week','journal-week-pro','journal-day','journal-email')
     or p_tokens is null or p_tokens not between 1 and 100000
     or p_global_budget is null or p_global_budget not between 1 and 10000000 then
    raise exception 'Invalid reservation';
  end if;
  perform pg_advisory_xact_lock(928634011);
  -- Recaps share the provider capacity guard but never debit a personal balance.
  if p_feature <> 'journal-moment' then
    if p_feature in ('journal-day','journal-email') and not public.has_pro(p_owner) then
      raise exception 'JOURNAL_PRO_REQUIRED';
    end if;
    if (select coalesce(sum(reserved_tokens),0) from public.ai_usage where day=d)+p_tokens>p_global_budget then
      raise exception 'JOURNAL_CAPACITY';
    end if;
    insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens,day)
      values(p_owner,replace(p_feature,'journal-','recap-'),p_hash,p_tokens,d) returning id into reservation;
    return reservation;
  end if;
  select a.* into allowance from public.journal_ai_allowances(p_owner) a
    where a.feature='moment';
  if not found then raise exception 'Usage controls are unavailable'; end if;
  if not allowance.enabled then
    raise exception 'JOURNAL_PRO_REQUIRED';
  end if;
  if allowance.remaining=0 then
    if allowance.period='day' then raise exception 'JOURNAL_DAY_LIMIT'; end if;
    raise exception 'JOURNAL_WEEK_LIMIT';
  end if;
  if (select coalesce(sum(reserved_tokens),0) from public.ai_usage where day=d)+p_tokens>p_global_budget then
    raise exception 'JOURNAL_CAPACITY';
  end if;
  update public.journal_ai_balances set used=used+1,updated_at=now()
    where owner_id=p_owner and feature=allowance.feature;
  insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens,day)
    values(p_owner,p_feature,p_hash,p_tokens,d) returning id into reservation;
  return reservation;
end $$;


-- An opted-in account can receive its in-app recap without enabling email.
alter table public.journal_cloud_profile add column daily_reflection boolean not null default false;
create table public.journal_daily_reflections (
  owner_id uuid not null references auth.users(id) on delete cascade,
  journal_date date not null,
  timezone text not null,
  claimed_at timestamptz not null default now(),
  source_hash text,
  reflection jsonb,
  primary key(owner_id,journal_date)
);
alter table public.journal_daily_reflections enable row level security;
revoke all on public.journal_daily_reflections from public,anon,authenticated;
grant select on public.journal_daily_reflections to authenticated;
grant all on public.journal_daily_reflections to service_role;
create policy own_paid_reflections on public.journal_daily_reflections for select to authenticated
using(owner_id=(select auth.uid()) and (select public.current_pro_access()));

create function public.claim_daily_reflections()
returns table(owner_id uuid,journal_date date,timezone text)
language sql set search_path='' as $$
  with candidates as (
    select p.owner_id, (now() at time zone tz.name)::date-1 as day, tz.name as zone
    from public.journal_cloud_profile p join pg_catalog.pg_timezone_names tz on tz.name=p.timezone
    where p.daily_reflection and public.has_pro(p.owner_id)
  ), eligible as (
    select c.* from candidates c where exists (
      select 1 from public.journal_cloud_pages j where j.owner_id=c.owner_id and j.journal_date=c.day and j.page is not null
    ) and not exists (
      select 1 from public.journal_daily_reflections r where r.owner_id=c.owner_id and r.journal_date=c.day
        and (r.reflection is not null or r.claimed_at>now()-interval '20 minutes')
    ) order by c.owner_id limit 5
  )
  insert into public.journal_daily_reflections as r(owner_id,journal_date,timezone)
    select owner_id,day,zone from eligible
    on conflict on constraint journal_daily_reflections_pkey do update set claimed_at=now(),timezone=excluded.timezone
    where r.reflection is null and r.claimed_at<=now()-interval '20 minutes'
    returning r.owner_id,r.journal_date,r.timezone
$$;
revoke all on function public.claim_daily_reflections() from public,anon,authenticated;
grant execute on function public.claim_daily_reflections() to service_role;

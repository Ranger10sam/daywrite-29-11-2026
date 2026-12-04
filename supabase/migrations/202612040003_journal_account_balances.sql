create table public.journal_ai_balances (
  owner_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check (feature in ('moment','week','day','email')),
  paid boolean not null,
  enabled boolean not null,
  period text not null check (period in ('day','week')),
  window_start date not null,
  resets_at timestamptz not null,
  base_limit integer check (base_limit between 1 and 100000),
  bonus_credits integer not null default 0 check (bonus_credits between 0 and 1000000),
  used integer not null default 0 check (used >= 0),
  remaining integer generated always as (
    case when not enabled then 0 when base_limit is null then null
      else greatest(0,base_limit+bonus_credits-used) end
  ) stored,
  updated_at timestamptz not null default now(),
  primary key (owner_id,feature)
);
create index journal_ai_balance_resets on public.journal_ai_balances(resets_at);
alter table public.journal_ai_balances enable row level security;
revoke all on public.journal_ai_balances from public,anon,authenticated,service_role;
grant select on public.journal_ai_balances to service_role;

create function public.refresh_journal_ai_balance(p_owner uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  paid_plan boolean := public.has_pro(p_owner);
  today date := (now() at time zone 'UTC')::date;
  policy record;
  balance public.journal_ai_balances%rowtype;
  first_day date;
  used_count integer;
  bonus integer;
begin
  perform pg_advisory_xact_lock(928634011);
  if p_owner is null or not exists(select 1 from auth.users where id=p_owner) then
    raise exception 'Account not found';
  end if;
  if (select count(*) from public.journal_ai_plan_limits
      where plan=case when paid_plan then 'pro' else 'free' end) <> 4 then
    raise exception 'Usage controls are unavailable';
  end if;
  for policy in select * from public.journal_ai_plan_limits
    where plan=case when paid_plan then 'pro' else 'free' end order by feature
  loop
    first_day := case when policy.period='day' then today
      else date_trunc('week',today::timestamp)::date end;
    select * into balance from public.journal_ai_balances
      where owner_id=p_owner and feature=policy.feature for update;
    -- Bootstrap from the audit trail only at creation, renewal or a plan/window
    -- change. Normal calls increment the same stored counter instead of recounting.
    if not found or balance.window_start<>first_day or balance.period<>policy.period
        or balance.paid<>paid_plan then
      select count(*)::integer into used_count from public.ai_usage u
        where u.owner_id=p_owner and u.day>=first_day
          and u.day<first_day+case when policy.period='day' then 1 else 7 end
          and case policy.feature
            when 'moment' then u.feature='journal-moment'
            when 'week' then u.feature in ('journal-week','journal-week-pro')
            when 'day' then u.feature='journal-day'
            when 'email' then u.feature='journal-email'
          end;
    else
      used_count := balance.used;
    end if;
    bonus := case when balance.window_start=first_day and balance.period=policy.period
      then balance.bonus_credits else 0 end;
    insert into public.journal_ai_balances(owner_id,feature,paid,enabled,period,
      window_start,resets_at,base_limit,bonus_credits,used)
    values(p_owner,policy.feature,paid_plan,policy.enabled,policy.period,first_day,
      (first_day+case when policy.period='day' then 1 else 7 end)::timestamp at time zone 'UTC',
      policy.limit_count,bonus,used_count)
    on conflict (owner_id,feature) do update set
      paid=excluded.paid,enabled=excluded.enabled,period=excluded.period,
      window_start=excluded.window_start,resets_at=excluded.resets_at,
      base_limit=excluded.base_limit,bonus_credits=excluded.bonus_credits,
      used=excluded.used,updated_at=now();
  end loop;
end $$;
revoke all on function public.refresh_journal_ai_balance(uuid) from public,anon,authenticated;
grant execute on function public.refresh_journal_ai_balance(uuid) to service_role;

create or replace function public.journal_ai_allowances(p_owner uuid)
returns table(paid boolean,feature text,enabled boolean,period text,limit_count integer,
  used integer,remaining integer,resets_at timestamptz)
language plpgsql volatile security definer set search_path='' as $$
begin
  perform public.refresh_journal_ai_balance(p_owner);
  return query select b.paid,b.feature,b.enabled,b.period,b.base_limit+b.bonus_credits,
    b.used,b.remaining,b.resets_at from public.journal_ai_balances b
    where b.owner_id=p_owner order by b.feature;
end $$;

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
  select a.* into allowance from public.journal_ai_allowances(p_owner) a
    where a.feature=case p_feature when 'journal-week-pro' then 'week'
      else substring(p_feature from 9) end;
  if not found then raise exception 'Usage controls are unavailable'; end if;
  if not allowance.enabled or (p_feature='journal-week-pro' and not allowance.paid) then
    raise exception 'JOURNAL_PRO_REQUIRED';
  end if;
  if allowance.remaining=0 then
    if p_feature='journal-moment' then
      if allowance.period='day' then raise exception 'JOURNAL_DAY_LIMIT'; end if;
      raise exception 'JOURNAL_WEEK_LIMIT';
    end if;
    raise exception 'JOURNAL_RECAP_LIMIT';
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

create or replace function public.release_journal_ai(reservation uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  usage public.ai_usage%rowtype;
begin
  perform pg_advisory_xact_lock(928634011);
  select * into usage from public.ai_usage where id=reservation for update;
  if not found or usage.feature not in ('journal-moment','journal-week','journal-week-pro','journal-day','journal-email') then
    return;
  end if;
  perform public.refresh_journal_ai_balance(usage.owner_id);
  update public.ai_usage set feature='journal-failed' where id=reservation;
  -- A late failure cannot add credits to a newer window. The audit marker also
  -- makes duplicate refunds harmless, including calls started before migration.
  update public.journal_ai_balances b set used=greatest(0,b.used-1),updated_at=now()
    where b.owner_id=usage.owner_id
      and b.feature=case usage.feature when 'journal-week-pro' then 'week'
        else substring(usage.feature from 9) end
      and usage.day>=b.window_start
      and usage.day<(b.resets_at at time zone 'UTC')::date;
end $$;

create function public.grant_journal_ai_credits(p_owner uuid,p_feature text,p_credits integer)
returns integer language plpgsql security definer set search_path='' as $$
declare
  balance integer;
begin
  if p_feature is null or p_feature not in ('moment','week','day','email')
      or p_credits is null or p_credits not between 1 and 100000 then
    raise exception 'Invalid credit grant';
  end if;
  perform public.refresh_journal_ai_balance(p_owner);
  update public.journal_ai_balances b
    set bonus_credits=b.bonus_credits+p_credits,updated_at=now()
    where b.owner_id=p_owner and b.feature=p_feature and b.enabled
      and b.base_limit is not null and b.bonus_credits+p_credits<=1000000
    returning b.remaining into balance;
  if not found then
    raise exception 'Credit grant requires an enabled capped allowance and available bonus capacity';
  end if;
  return balance;
end $$;
revoke all on function public.grant_journal_ai_credits(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.grant_journal_ai_credits(uuid,text,integer) to service_role;

create function public.reset_journal_ai_balances()
returns integer language plpgsql security definer set search_path='' as $$
declare
  account record;
  refreshed integer := 0;
begin
  perform pg_advisory_xact_lock(928634011);
  for account in select distinct owner_id from public.journal_ai_balances where resets_at<=now()
  loop
    perform public.refresh_journal_ai_balance(account.owner_id);
    refreshed := refreshed+1;
  end loop;
  return refreshed;
end $$;
revoke all on function public.reset_journal_ai_balances() from public,anon,authenticated;
grant execute on function public.reset_journal_ai_balances() to service_role;

-- Preserve already-consumed allowances when switching to stored balances.
do $$
declare account record;
begin
  for account in select id from auth.users
  loop
    perform public.refresh_journal_ai_balance(account.id);
  end loop;
end $$;

create table public.journal_ai_plan_limits (
  plan text not null check (plan in ('free','pro')),
  feature text not null check (feature in ('moment','week','day','email')),
  enabled boolean not null,
  period text not null check (period in ('day','week')),
  limit_count integer check (limit_count between 1 and 100000),
  primary key (plan,feature),
  check (feature <> 'moment' or limit_count is not null)
);
alter table public.journal_ai_plan_limits enable row level security;
revoke all on public.journal_ai_plan_limits from public,anon,authenticated;
grant select on public.journal_ai_plan_limits to service_role;

-- Initial values preserve existing access. NULL means no personal request cap,
-- not an exemption from the provider's shared daily token budget.
insert into public.journal_ai_plan_limits values
  ('free','moment',true,'week',3), ('pro','moment',true,'day',5),
  ('free','week',true,'week',1), ('pro','week',true,'week',null),
  ('free','day',false,'day',null), ('pro','day',true,'day',null),
  ('free','email',false,'day',null), ('pro','email',true,'day',null);

create function public.journal_ai_allowances(p_owner uuid)
returns table(paid boolean,feature text,enabled boolean,period text,limit_count integer,
  used integer,remaining integer,resets_at timestamptz)
language sql volatile security definer set search_path='' as $$
  with account as (
    select public.has_pro(p_owner) paid, (now() at time zone 'UTC')::date today
  ), bounds as (
    select a.paid,l.*,case when l.period='day' then a.today
      else date_trunc('week',a.today::timestamp)::date end first_day
    from account a join public.journal_ai_plan_limits l
      on l.plan=case when a.paid then 'pro' else 'free' end
  ), counts as (
    select b.*, (select count(*)::integer from public.ai_usage u
      where u.owner_id=p_owner and u.day>=b.first_day
      and u.day<b.first_day+case when b.period='day' then 1 else 7 end
      and case b.feature
        when 'moment' then u.feature='journal-moment'
        when 'week' then u.feature in ('journal-week','journal-week-pro')
        when 'day' then u.feature='journal-day'
        when 'email' then u.feature='journal-email'
      end) used
    from bounds b
  )
  select c.paid,c.feature,c.enabled,c.period,c.limit_count,c.used,
    case when not c.enabled then 0 when c.limit_count is null then null
      else greatest(0,c.limit_count-c.used) end,
    (c.first_day+case when c.period='day' then 1 else 7 end)::timestamp at time zone 'UTC'
  from counts c order by c.feature;
$$;
revoke all on function public.journal_ai_allowances(uuid) from public,anon,authenticated;
grant execute on function public.journal_ai_allowances(uuid) to service_role;

-- Keep the existing app endpoint compatible with already published builds.
create or replace function public.journal_moment_allowance(p_owner uuid)
returns table(paid boolean,remaining integer,resets_at timestamptz)
language sql volatile security definer set search_path='' as $$
  select a.paid,a.remaining,a.resets_at from public.journal_ai_allowances(p_owner) a
    where a.feature='moment';
$$;

create or replace function public.reserve_journal_ai(p_owner uuid,p_feature text,p_hash text,p_tokens integer,p_global_budget integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  d date := (now() at time zone 'UTC')::date;
  allowance record;
  reservation uuid;
begin
  if p_feature not in ('journal-moment','journal-week','journal-week-pro','journal-day','journal-email')
     or p_tokens not between 1 and 100000 or p_global_budget not between 1 and 10000000 then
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
  insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens,day)
    values(p_owner,p_feature,p_hash,p_tokens,d) returning id into reservation;
  return reservation;
end $$;

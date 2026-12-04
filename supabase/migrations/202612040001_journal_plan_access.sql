-- The service decides the plan and time window while holding the same budget lock as legacy AI.
grant execute on function public.has_pro(uuid) to service_role;
create function public.journal_moment_allowance(p_owner uuid)
returns table(paid boolean, remaining integer, resets_at timestamptz)
language sql volatile security definer set search_path='' as $$
  with plan as (select public.has_pro(p_owner) paid, (now() at time zone 'UTC')::date d),
  bounds as (select paid, case when paid then d else date_trunc('week',d::timestamp)::date end first_day,
    case when paid then 1 else 7 end days, case when paid then 5 else 3 end maximum from plan)
  select paid, greatest(0,maximum-(select count(*)::integer from public.ai_usage
    where owner_id=p_owner and feature='journal-moment' and day>=first_day)),
    (first_day+days)::timestamp at time zone 'UTC' from bounds;
$$;
revoke all on function public.journal_moment_allowance(uuid) from public,anon,authenticated;
grant execute on function public.journal_moment_allowance(uuid) to service_role;
create function public.reserve_journal_ai(p_owner uuid,p_feature text,p_hash text,p_tokens integer,p_global_budget integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  d date := (now() at time zone 'UTC')::date;
  paid boolean := public.has_pro(p_owner);
  remaining integer;
  reservation uuid;
begin
  if p_feature not in ('journal-moment','journal-week','journal-week-pro','journal-day','journal-email')
     or p_tokens not between 1 and 100000 or p_global_budget not between 1 and 10000000 then
    raise exception 'Invalid reservation';
  end if;
  perform pg_advisory_xact_lock(928634011);
  if p_feature in ('journal-day','journal-email','journal-week-pro') and not paid then raise exception 'JOURNAL_PRO_REQUIRED'; end if;
  if p_feature='journal-moment' then
    select a.remaining into remaining from public.journal_moment_allowance(p_owner) a;
    if remaining=0 and paid then raise exception 'JOURNAL_DAY_LIMIT'; end if;
    if remaining=0 then raise exception 'JOURNAL_WEEK_LIMIT'; end if;
  elsif p_feature='journal-week' and not paid and exists(select 1 from public.ai_usage where owner_id=p_owner
      and feature in ('journal-week','journal-week-pro') and day>=date_trunc('week',d::timestamp)::date) then
    raise exception 'JOURNAL_RECAP_LIMIT';
  end if;
  if (select coalesce(sum(reserved_tokens),0) from public.ai_usage where day=d)+p_tokens>p_global_budget then
    raise exception 'JOURNAL_CAPACITY';
  end if;
  insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens,day)
    values(p_owner,p_feature,p_hash,p_tokens,d) returning id into reservation;
  return reservation;
end $$;
revoke all on function public.reserve_journal_ai(uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.reserve_journal_ai(uuid,text,text,integer,integer) to service_role;

-- Preserve provider-budget accounting while returning the personal allowance on failures.
create function public.release_journal_ai(reservation uuid)
returns void language sql security definer set search_path='' as $$
  update public.ai_usage set feature='journal-failed' where id=reservation and feature like 'journal-%';
$$;
revoke all on function public.release_journal_ai(uuid) from public,anon,authenticated;
grant execute on function public.release_journal_ai(uuid) to service_role;

create function public.guard_recap_email() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.recap_email and (tg_op='INSERT' or not old.recap_email) and not public.has_pro(new.owner_id) then
    raise exception 'JOURNAL_PRO_REQUIRED';
  end if;
  return new;
end $$;
create trigger journal_email_opt_in before insert or update on public.journal_cloud_profile
for each row execute function public.guard_recap_email();

create or replace function public.claim_journal_recaps()
returns table(owner_id uuid, journal_date date, timezone text)
language sql set search_path = '' as $$
  with candidates as (
    select p.owner_id, (now() at time zone tz.name)::date - 1 as day, tz.name as timezone
    from public.journal_cloud_profile p
    join pg_catalog.pg_timezone_names tz on tz.name = p.timezone
    where p.recap_email and public.has_pro(p.owner_id)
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

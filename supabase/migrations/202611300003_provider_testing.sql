-- Testing allowances are server-owned and apply only to an isolated development project.
alter table public.ai_usage drop constraint ai_usage_reserved_tokens_check;
alter table public.ai_usage add constraint ai_usage_reserved_tokens_check check(reserved_tokens between 1 and 100000);
alter table public.runtime_settings add column dev_ai_daily_limit integer not null default 200 check(dev_ai_daily_limit between 1 and 1000),add column dev_ai_feature_limit integer not null default 100 check(dev_ai_feature_limit between 1 and 1000);
grant update(dev_ai_daily_limit,dev_ai_feature_limit) on public.runtime_settings to service_role;
create or replace function public.reserve_ai_request(p_owner uuid,p_feature text,p_hash text,p_tokens integer,p_global_budget integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare daily_limit integer;feature_limit integer;settings public.runtime_settings;d date:=(now() at time zone 'UTC')::date;begin
 if p_tokens not between 1 and 100000 or p_global_budget not between 1 and 10000000 then raise exception 'Invalid budget';end if;
 if p_feature not in('plan-journey','refresh-missions','analyze-progress','suggest-adaptation','rescue-journey','generate-insight')then raise exception 'Invalid feature';end if;
 perform pg_advisory_xact_lock(928634011);
 select * into settings from public.runtime_settings where id=1;
 daily_limit:=case when public.has_pro(p_owner) then 30 else 4 end;
 feature_limit:=case when public.has_pro(p_owner) then 12 else 2 end;
 if settings.environment='development' then daily_limit:=settings.dev_ai_daily_limit;feature_limit:=settings.dev_ai_feature_limit;end if;
 if(select count(*) from public.ai_usage where owner_id=p_owner and day=d)>=daily_limit
 or(select count(*) from public.ai_usage where owner_id=p_owner and day=d and feature=p_feature)>=feature_limit
 or(select coalesce(sum(reserved_tokens),0) from public.ai_usage where day=d)+p_tokens>p_global_budget then return false;end if;
 insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens,day)values(p_owner,p_feature,p_hash,p_tokens,d);return true;
end $$;

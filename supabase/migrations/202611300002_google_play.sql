-- Direct Google Play provenance. No client may write purchase tokens or grants.
alter table public.user_entitlements drop constraint user_entitlements_provider_check;
alter table public.user_entitlements alter column provider set default 'google_play';
alter table public.user_entitlements add constraint user_entitlements_provider_check check(provider in ('revenuecat','google_play'));
create table public.play_billing_accounts(owner_id uuid primary key references auth.users(id) on delete cascade,account_hash text not null unique check(account_hash ~ '^[a-f0-9]{64}$'));
create table public.play_purchases(
 purchase_token text primary key check(length(purchase_token) between 1 and 4096),
 owner_id uuid not null references auth.users(id) on delete cascade,
 active boolean not null,expires_at timestamptz,product_id text,environment text not null check(environment in ('PRODUCTION','SANDBOX')),
 verified_at timestamptz not null,superseded_by text
);
create index play_purchases_owner on public.play_purchases(owner_id);
alter table public.play_billing_accounts enable row level security;
alter table public.play_purchases enable row level security;
revoke all on public.play_billing_accounts,public.play_purchases from public,anon,authenticated;
grant all on public.play_billing_accounts,public.play_purchases to service_role;

create function public.save_play_purchase(p_token text,p_owner uuid,p_active boolean,p_expires timestamptz,p_product text,p_environment text,p_verified timestamptz,p_linked text default null)
returns void language plpgsql security definer set search_path='' as $$
declare best public.play_purchases;begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
 if exists(select 1 from public.play_purchases where purchase_token in(p_token,p_linked) and owner_id<>p_owner) then raise exception 'Purchase belongs to another account';end if;
 insert into public.play_purchases(purchase_token,owner_id,active,expires_at,product_id,environment,verified_at)
 values(p_token,p_owner,p_active,p_expires,p_product,p_environment,p_verified)
 on conflict(purchase_token) do update set active=excluded.active,expires_at=excluded.expires_at,product_id=excluded.product_id,environment=excluded.environment,verified_at=excluded.verified_at
 where public.play_purchases.owner_id=excluded.owner_id and public.play_purchases.verified_at<=excluded.verified_at;
 if p_linked is not null and p_active then update public.play_purchases set superseded_by=p_token,active=false where purchase_token=p_linked and owner_id=p_owner;end if;
 select * into best from public.play_purchases where owner_id=p_owner and active and superseded_by is null and expires_at>now() and verified_at>now()-interval '30 days'
 order by (environment='PRODUCTION') desc,expires_at desc limit 1;
 insert into public.user_entitlements(owner_id,active,expires_at,product_id,environment,verified_at,provider)
 values(p_owner,best.purchase_token is not null,best.expires_at,best.product_id,coalesce(best.environment,'PRODUCTION'),now(),'google_play')
 on conflict(owner_id) do update set active=excluded.active,expires_at=excluded.expires_at,product_id=excluded.product_id,environment=excluded.environment,verified_at=excluded.verified_at,provider='google_play';
end $$;
revoke all on function public.save_play_purchase(text,uuid,boolean,timestamptz,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.save_play_purchase(text,uuid,boolean,timestamptz,text,text,timestamptz,text) to service_role;

create or replace function public.has_pro(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_entitlements e where e.owner_id=p_owner and e.provider='google_play' and e.active and e.expires_at>now() and e.verified_at>now()-interval '30 days'
 and (e.environment='PRODUCTION' or e.environment='SANDBOX' and exists(select 1 from public.runtime_settings s where s.id=1 and s.environment='development' and s.allow_sandbox))
 and exists(select 1 from public.play_purchases p where p.owner_id=e.owner_id and p.active and p.superseded_by is null and p.environment=e.environment and p.expires_at>=e.expires_at and p.verified_at>now()-interval '30 days'));
$$;

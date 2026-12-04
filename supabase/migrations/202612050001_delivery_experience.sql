-- Account-owned snapshots let a notification open the exact text that was delivered.
create table public.journal_delivered_reflections (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users on delete cascade,
 journal_date date not null, kind text not null check(kind in ('daily','email','test')), reflection jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.journal_delivered_reflections enable row level security;
revoke all on public.journal_delivered_reflections from anon,authenticated;
grant select on public.journal_delivered_reflections to authenticated;
grant all on public.journal_delivered_reflections to service_role;
create policy read_delivered on public.journal_delivered_reflections for select to authenticated using(owner_id=(select auth.uid()));

-- Called only by the gated diagnostic endpoint. All inserts commit together; retries preserve edits.
create function public.seed_journal_week(p_owner uuid,p_pages jsonb,p_habits jsonb) returns void language plpgsql set search_path='' as $$
begin
 insert into public.journal_cloud_pages(owner_id,id,journal_date,page)
 select p_owner,(p->>'id')::uuid,(p->>'date')::date,p from jsonb_array_elements(p_pages) p on conflict do nothing;
 insert into public.journal_habit_records(owner_id,id,journal_date,page)
 select p_owner,(h->>'id')::uuid,(h->>'date')::date,h from jsonb_array_elements(p_habits) h on conflict do nothing;
end $$;
revoke all on function public.seed_journal_week(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.seed_journal_week(uuid,jsonb,jsonb) to service_role;

alter table public.journal_cloud_profile add column upgrade_reminders boolean not null default false;
create table public.journal_upgrade_deliveries(owner_id uuid references auth.users on delete cascade, delivery_date date, primary key(owner_id,delivery_date));
alter table public.journal_upgrade_deliveries enable row level security;
revoke all on public.journal_upgrade_deliveries from public,anon,authenticated;
grant all on public.journal_upgrade_deliveries to service_role;
create function public.claim_upgrade_reminders() returns table(owner_id uuid, delivery_date date) language sql set search_path='' as $$
 with eligible as (
 select p.owner_id,(now() at time zone tz.name)::date as delivery_date from public.journal_cloud_profile p
 join pg_catalog.pg_timezone_names tz on tz.name=p.timezone where p.upgrade_reminders and not public.has_pro(p.owner_id)
 and extract(hour from now() at time zone tz.name)=18 and exists(select from public.journal_push_targets t where t.owner_id=p.owner_id)
 and not exists(select from public.journal_upgrade_deliveries d where d.owner_id=p.owner_id and d.delivery_date=(now() at time zone tz.name)::date)
 order by p.owner_id limit 100)
 insert into public.journal_upgrade_deliveries select * from eligible on conflict do nothing returning owner_id,delivery_date
$$;
revoke all on function public.claim_upgrade_reminders() from public,anon,authenticated;
grant execute on function public.claim_upgrade_reminders() to service_role;

alter table public.play_purchases add column lifecycle_state text;
create table public.play_email_outbox (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users on delete cascade,
 kind text not null check(kind in ('purchase','cancellation')), expires_at timestamptz, environment text not null,
 created_at timestamptz not null default now(), claimed_at timestamptz, sent_at timestamptz
);
alter table public.play_email_outbox enable row level security;
revoke all on public.play_email_outbox from public,anon,authenticated;
grant all on public.play_email_outbox to service_role;
create function public.record_verified_play_purchase(p_token text,p_owner uuid,p_active boolean,p_expires timestamptz,p_product text,p_environment text,p_verified timestamptz,p_linked text,p_state text)
returns void language plpgsql set search_path='' as $$
declare prev public.play_purchases; notice text;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
 select * into prev from public.play_purchases where purchase_token=p_token;
 perform public.save_play_purchase(p_token,p_owner,p_active,p_expires,p_product,p_environment,p_verified,p_linked);
 if prev.verified_at>p_verified or prev.superseded_by is not null or p_state is null then return; end if;
 if p_state='SUBSCRIPTION_STATE_ACTIVE' and p_active and (prev.purchase_token is null or prev.lifecycle_state='SUBSCRIPTION_STATE_PENDING') then notice:='purchase';
 elsif p_state='SUBSCRIPTION_STATE_CANCELED' and prev.lifecycle_state is distinct from p_state then notice:='cancellation';
 end if;
 update public.play_purchases set lifecycle_state=p_state where purchase_token=p_token;
 if notice is not null then insert into public.play_email_outbox(owner_id,kind,expires_at,environment) values(p_owner,notice,p_expires,p_environment); end if;
end $$;
revoke all on function public.record_verified_play_purchase(text,uuid,boolean,timestamptz,text,text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.record_verified_play_purchase(text,uuid,boolean,timestamptz,text,text,timestamptz,text,text) to service_role;
create index play_email_pending on public.play_email_outbox(owner_id,created_at,id) where sent_at is null;
create function public.claim_play_emails() returns setof public.play_email_outbox language sql set search_path='' as $$
 with pending as (select id from public.play_email_outbox where sent_at is null and (claimed_at is null or claimed_at < now()-interval '10 minutes')
 order by claimed_at nulls first,created_at limit 15 for update skip locked)
 update public.play_email_outbox q set claimed_at=now() from pending where q.id=pending.id returning q.*
$$;
revoke all on function public.claim_play_emails() from public,anon,authenticated;
grant execute on function public.claim_play_emails() to service_role;

begin;
insert into auth.users(id) values('55555555-5555-4555-8555-555555555555');
set local role service_role;
do $$
declare
  u uuid := '55555555-5555-4555-8555-555555555555';
  j uuid := gen_random_uuid();
  d date := (now() at time zone 'UTC')::date-1;
begin
  perform public.reserve_journal_ai(u,'journal-week','week',100,100000) from generate_series(1,5);
  if (select remaining from public.journal_moment_allowance(u))<>3 then raise exception 'weekly used moment credits'; end if;
  begin
    perform public.reserve_journal_ai(u,'journal-day','free',100,100000);
    raise exception 'expected denial';
  exception when others then if sqlerrm<>'JOURNAL_PRO_REQUIRED' then raise; end if; end;
  perform public.save_play_purchase('nightly-plan',u,true,'2099-01-01','daywrite_pro','PRODUCTION',now());
  perform public.reserve_journal_ai(u,'journal-day','daily',100,100000);
  insert into public.journal_cloud_profile(owner_id) values(u);
  insert into public.journal_cloud_pages(owner_id,id,journal_date,page) values(u,j,d,jsonb_build_object('ownerId',u,'id',j,'date',d));
  if exists(select 1 from public.claim_daily_reflections()) then raise exception 'unconsented recap'; end if;
  update public.journal_cloud_profile set daily_reflection=true where owner_id=u;
  if not exists(select 1 from public.claim_daily_reflections() where owner_id=u and journal_date=d) then raise exception 'missing daily claim'; end if;
  if exists(select 1 from public.claim_daily_reflections()) then raise exception 'duplicate claim'; end if;
end $$;
rollback;

begin;
insert into auth.users(id) values ('55555555-5555-4555-8555-555555555555');
set local role service_role;
do $$
declare
  owner uuid := '55555555-5555-4555-8555-555555555555';
  id uuid;
begin
  perform public.reserve_journal_ai(owner,'journal-moment','x',100,100000) from generate_series(1,3);
  begin
    perform public.reserve_journal_ai(owner,'journal-moment','x',100,100000);
    raise exception 'expected weekly limit';
  exception when others then if sqlerrm <> 'JOURNAL_WEEK_LIMIT' then raise; end if; end;
  select u.id into id from public.ai_usage u where u.owner_id=owner limit 1;
  perform public.release_journal_ai(id);
  perform public.reserve_journal_ai(owner,'journal-moment','retry',100,100000);
  perform public.reserve_journal_ai(owner,'journal-week','w',100,100000);
  begin
    perform public.reserve_journal_ai(owner,'journal-week','other',100,100000);
    raise exception 'expected weekly recap limit';
  exception when others then if sqlerrm <> 'JOURNAL_RECAP_LIMIT' then raise; end if; end;
  begin
    insert into public.journal_cloud_profile(owner_id,recap_email) values(owner,true);
    raise exception 'expected opt-in denial';
  exception when others then if sqlerrm <> 'JOURNAL_PRO_REQUIRED' then raise; end if; end;
  perform public.save_play_purchase('journal-proof',owner,true,'2099-01-01','daywrite_pro','PRODUCTION',now());
  perform public.reserve_journal_ai(owner,'journal-moment','paid',100,100000) from generate_series(1,2);
  begin
    perform public.reserve_journal_ai(owner,'journal-moment','extra',100,100000);
    raise exception 'expected daily limit';
  exception when others then if sqlerrm <> 'JOURNAL_DAY_LIMIT' then raise; end if; end;
  perform public.reserve_journal_ai(owner,'journal-day','day',100,100000);
  perform public.reserve_journal_ai(owner,'journal-week-pro','week',100,100000);
  insert into public.journal_cloud_profile(owner_id,recap_email) values(owner,true);
  perform public.save_play_purchase('journal-proof',owner,false,now(),'daywrite_pro','PRODUCTION',now()+interval '1 second');
  begin
    perform public.reserve_journal_ai(owner,'journal-email','expired',100,100000);
    raise exception 'expected email denial after expiry';
  exception when others then if sqlerrm <> 'JOURNAL_PRO_REQUIRED' then raise; end if; end;
  update public.journal_cloud_profile set recap_email=false where owner_id=owner;
end $$;
reset role;
do $$
declare
  owner uuid := '55555555-5555-4555-8555-555555555555';
  a record;
  reservation uuid;
begin
  -- The expired account is Free again. Changing configuration must affect both
  -- the displayed allowance and the next reservation without a redeploy.
  update public.journal_ai_plan_limits set limit_count=4 where plan='free' and feature='moment';
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.limit_count<>4 or a.used<>5 or a.remaining<>0 or a.period<>'week' or a.paid then
    raise exception 'incorrect configurable free usage: %',row_to_json(a);
  end if;
  update public.journal_ai_plan_limits set limit_count=6 where plan='free' and feature='moment';
  reservation := public.reserve_journal_ai(owner,'journal-moment','configured',100,100000);
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.remaining<>0 or a.used<>6 then raise exception 'configuration not enforced'; end if;
  perform public.release_journal_ai(reservation);
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.remaining<>1 or a.used<>5 then raise exception 'refund missing from usage'; end if;
  -- Both weekly feature variants share the same allowance.
  update public.journal_ai_plan_limits set limit_count=3 where plan='free' and feature='week';
  select * into a from public.journal_ai_allowances(owner) where feature='week';
  if a.used<>2 or a.remaining<>1 then raise exception 'weekly recap usage missing'; end if;
  perform public.reserve_journal_ai(owner,'journal-week','configured-week',100,100000);
  begin
    perform public.reserve_journal_ai(owner,'journal-week','over-cap',100,100000);
    raise exception 'expected configured recap cap';
  exception when others then if sqlerrm<>'JOURNAL_RECAP_LIMIT' then raise; end if; end;
  perform public.save_play_purchase('journal-proof',owner,true,'2099-01-01','daywrite_pro','PRODUCTION',now()+interval '2 seconds');
  select * into a from public.journal_ai_allowances(owner) where feature='day';
  if not a.enabled or a.used<>1 or a.remaining is not null then raise exception 'uncapped daily recap usage missing'; end if;
  update public.journal_ai_plan_limits set limit_count=1 where plan='pro' and feature='day';
  begin
    perform public.reserve_journal_ai(owner,'journal-day','capped-day',100,100000);
    raise exception 'expected configured daily recap cap';
  exception when others then if sqlerrm<>'JOURNAL_RECAP_LIMIT' then raise; end if; end;
  update public.journal_ai_plan_limits set limit_count=1 where plan='pro' and feature='email';
  perform public.reserve_journal_ai(owner,'journal-email','email',100,100000);
  select * into a from public.journal_ai_allowances(owner) where feature='email';
  if a.used<>1 or a.remaining<>0 then raise exception 'email usage missing'; end if;
  update public.journal_ai_plan_limits set enabled=false where plan='pro' and feature='moment';
  begin
    perform public.reserve_journal_ai(owner,'journal-moment','disabled',100,100000);
    raise exception 'expected disabled feature denial';
  exception when others then if sqlerrm<>'JOURNAL_PRO_REQUIRED' then raise; end if; end;
end $$;
set local role authenticated;
do $$
begin
  begin
    update public.journal_ai_plan_limits set limit_count=100;
    raise exception 'client changed plan limits';
  exception when insufficient_privilege then null; end;
  begin
    perform public.journal_ai_allowances('55555555-5555-4555-8555-555555555555');
    raise exception 'client read privileged usage';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

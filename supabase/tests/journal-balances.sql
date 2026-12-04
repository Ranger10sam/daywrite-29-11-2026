begin;
insert into auth.users(id) values
  ('66666666-6666-4666-8666-666666666666'),
  ('77777777-7777-4777-8777-777777777777');
-- A request recorded before the balance row existed must not be forgotten.
insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens)
values('66666666-6666-4666-8666-666666666666','journal-moment','existing',100);
set local role service_role;
do $$
declare
  owner uuid := '66666666-6666-4666-8666-666666666666';
  other_owner uuid := '77777777-7777-4777-8777-777777777777';
  a record;
  reservation uuid;
begin
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.used<>1 or a.remaining<>2 then raise exception 'existing usage not bootstrapped'; end if;
  reservation := public.reserve_journal_ai(owner,'journal-moment','next',100,100000);
  if (select remaining from public.journal_ai_balances where owner_id=owner and feature='moment')<>1 then
    raise exception 'stored balance not deducted';
  end if;
  if public.grant_journal_ai_credits(owner,'moment',10)<>11 then raise exception 'top-up incorrect'; end if;
  select * into a from public.journal_ai_allowances(other_owner) where feature='moment';
  if a.limit_count<>3 or a.remaining<>3 then raise exception 'top-up affected another account'; end if;
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.limit_count<>13 or a.used<>2 or a.remaining<>11 then raise exception 'usage omits bonus'; end if;
  if (select limit_count from public.journal_ai_plan_limits where plan='free' and feature='moment')<>3 then
    raise exception 'top-up changed plan limits';
  end if;
  reservation := public.reserve_journal_ai(owner,'journal-moment','bonus-use',100,100000);
  if (select remaining from public.journal_ai_balances where owner_id=owner and feature='moment')<>10 then
    raise exception 'bonus not consumed';
  end if;
  perform public.release_journal_ai(reservation);
  perform public.release_journal_ai(reservation);
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.remaining<>11 or a.used<>2 then raise exception 'duplicate refund changed balance'; end if;
  if (select count(*) from public.journal_ai_balances where owner_id=owner)<>4 then
    raise exception 'usage requests duplicated balance rows';
  end if;
  perform public.grant_journal_ai_credits(owner,'week',2);
  perform public.reserve_journal_ai(owner,'journal-week','week-bonus',100,100000);
  select * into a from public.journal_ai_allowances(owner) where feature='week';
  if a.used<>1 or a.limit_count<>3 or a.remaining<>2 then raise exception 'recap top-up incorrect'; end if;
  begin
    perform public.grant_journal_ai_credits(owner,'day',1);
    raise exception 'grant bypassed plan access';
  exception when others then
    if sqlerrm<>'Credit grant requires an enabled capped allowance and available bonus capacity' then raise; end if;
  end;
  begin
    perform public.grant_journal_ai_credits(owner,'moment',-1);
    raise exception 'negative grant accepted';
  exception when others then if sqlerrm<>'Invalid credit grant' then raise; end if; end;
  begin
    perform public.reserve_journal_ai(owner,'journal-moment','capacity',100,1);
    raise exception 'bonus bypassed global budget';
  exception when others then if sqlerrm<>'JOURNAL_CAPACITY' then raise; end if; end;
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.remaining<>11 then raise exception 'rejected request spent credit'; end if;
  perform public.save_play_purchase('balance-proof',other_owner,true,'2099-01-01','daywrite_pro','PRODUCTION',now());
  begin
    perform public.grant_journal_ai_credits(other_owner,'day',1);
    raise exception 'uncapped grant accepted';
  exception when others then
    if sqlerrm<>'Credit grant requires an enabled capped allowance and available bonus capacity' then raise; end if;
  end;
end $$;
reset role;
do $$
declare
  owner uuid := '66666666-6666-4666-8666-666666666666';
  other_owner uuid := '77777777-7777-4777-8777-777777777777';
  a record;
  old_reservation uuid;
begin
  old_reservation := public.reserve_journal_ai(other_owner,'journal-moment','old-window',100,100000);
  perform public.grant_journal_ai_credits(other_owner,'moment',10);
  -- Move the previous request and balance window into yesterday to exercise
  -- the same renewal function that the midnight job runs.
  update public.ai_usage set day=(now() at time zone 'UTC')::date-1 where id=old_reservation;
  update public.journal_ai_balances
    set window_start=window_start-1,resets_at=now()-interval '1 second'
    where owner_id=other_owner and feature='moment';
  if public.reset_journal_ai_balances()<>1 then raise exception 'scheduled reset missed account'; end if;
  select * into a from public.journal_ai_allowances(other_owner) where feature='moment';
  if a.used<>0 or a.remaining<>5 or a.limit_count<>5
      or a.resets_at<>(((now() at time zone 'UTC')::date+1)::timestamp at time zone 'UTC') then
    raise exception 'daily balance did not renew: %',row_to_json(a);
  end if;
  perform public.reserve_journal_ai(other_owner,'journal-moment','new-window',100,100000);
  perform public.release_journal_ai(old_reservation);
  select * into a from public.journal_ai_allowances(other_owner) where feature='moment';
  if a.remaining<>4 or a.used<>1 then raise exception 'old refund changed new window'; end if;
  if public.reset_journal_ai_balances()<>0 then raise exception 'reset not idempotent'; end if;
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.limit_count<>13 or a.remaining<>11 then raise exception 'daily job reset weekly credits early'; end if;
  -- Exercise missed weekly renewal through an ordinary usage read, with no cron.
  update public.ai_usage set day=(now() at time zone 'UTC')::date-14 where owner_id=owner;
  update public.journal_ai_balances set window_start=window_start-14,resets_at=now()-interval '1 second'
    where owner_id=owner and feature in ('moment','week');
  select * into a from public.journal_ai_allowances(owner) where feature='moment';
  if a.used<>0 or a.remaining<>3 or a.limit_count<>3
      or a.resets_at<>((date_trunc('week',now() at time zone 'UTC')+interval '7 days') at time zone 'UTC') then
    raise exception 'lazy weekly reset incorrect: %',row_to_json(a);
  end if;
  select * into a from public.journal_ai_allowances(owner) where feature='week';
  if a.used<>0 or a.remaining<>1 then raise exception 'weekly recap did not renew'; end if;
end $$;
set local role authenticated;
do $$
begin
  begin
    perform 1 from public.journal_ai_balances;
    raise exception 'client read privileged account balances';
  exception when insufficient_privilege then null; end;
  begin
    update public.journal_ai_balances set bonus_credits=100;
    raise exception 'client changed account balance';
  exception when insufficient_privilege then null; end;
  begin
    perform public.grant_journal_ai_credits('66666666-6666-4666-8666-666666666666','moment',100);
    raise exception 'client granted credits';
  exception when insufficient_privilege then null; end;
  begin
    perform public.reset_journal_ai_balances();
    raise exception 'client reset balances';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

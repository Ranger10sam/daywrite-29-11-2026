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
rollback;

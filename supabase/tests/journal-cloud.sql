insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','one@example.test'),
 ('10000000-0000-4000-8000-000000000002','two@example.test');
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select public.write_journal_habit_record(
 auth.uid(), '30000000-0000-4000-8000-000000000001', current_date,
 jsonb_build_object('ownerId',auth.uid(),'id','30000000-0000-4000-8000-000000000001','date',current_date,'kind','definition','title','newer'), 2
);
select public.write_journal_habit_record(
 auth.uid(), '30000000-0000-4000-8000-000000000001', current_date,
 jsonb_build_object('ownerId',auth.uid(),'id','30000000-0000-4000-8000-000000000001','date',current_date,'kind','definition','title','older'), 1
);
do $$ begin
 if (select page->>'title' from public.journal_habit_records) is distinct from 'newer' then raise exception 'stale habit write won'; end if;
 begin
  perform public.write_journal_habit_record('10000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000001', current_date, null, 3);
  raise exception 'cross-owner habit write allowed';
 exception when invalid_parameter_value then null;
 end;
end $$;
select public.write_journal_cloud_page(
 auth.uid(), '20000000-0000-4000-8000-000000000001', current_date - 1,
 jsonb_build_object('ownerId',auth.uid(),'id','20000000-0000-4000-8000-000000000001','date',current_date - 1, 'text','newer'), 2
);
select public.write_journal_cloud_page(
 auth.uid(), '20000000-0000-4000-8000-000000000001', current_date - 1,
 jsonb_build_object('ownerId',auth.uid(),'id','20000000-0000-4000-8000-000000000001','date',current_date - 1, 'text','older'), 1
);
do $$ begin
 if (select page->>'text' from public.journal_cloud_pages) is distinct from 'newer' then raise exception 'stale write won'; end if;
 begin
  perform public.write_journal_cloud_page(
   auth.uid(), '20000000-0000-4000-8000-000000000002', current_date,
   jsonb_build_object('ownerId',auth.uid(),'id','20000000-0000-4000-8000-000000000002','date',current_date,'text',repeat('a',786433)), 3
  );
  raise exception 'oversized journal payload allowed';
 exception when check_violation then null; end;
 begin
  perform public.write_journal_cloud_page('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',current_date,null,3);
  raise exception 'cross-owner write allowed';
 exception when invalid_parameter_value then null; end;
end $$;
insert into public.journal_cloud_profile(owner_id,timezone,onboarded,recap_email) values(auth.uid(),'UTC',true,true);
set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$ begin
 if exists(select 1 from public.journal_cloud_pages) or exists(select 1 from public.journal_cloud_profile)
   or exists(select 1 from public.journal_habit_records)
 then raise exception 'cross-owner read allowed'; end if;
end $$;
reset role;
set role service_role;
do $$ begin
 if (select count(*) from public.claim_journal_recaps()) <> 1 then raise exception 'should claim one eligible recap'; end if;
 if (select count(*) from public.claim_journal_recaps()) <> 0 then raise exception 'duplicate recap claim'; end if;
 if not public.claim_journal_test('10000000-0000-4000-8000-000000000001','test-push') then raise exception 'first test should be allowed'; end if;
 if public.claim_journal_test('10000000-0000-4000-8000-000000000001','test-push') then raise exception 'test cooldown failed'; end if;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select public.write_journal_cloud_page(auth.uid(),'20000000-0000-4000-8000-000000000001',current_date - 1,null,3);
select public.write_journal_cloud_page(
 auth.uid(), '20000000-0000-4000-8000-000000000001', current_date - 1,
 jsonb_build_object('ownerId',auth.uid(),'id','20000000-0000-4000-8000-000000000001','date',current_date - 1), 4
);
do $$ begin
 if not exists(select 1 from public.journal_cloud_pages where page is null)
 then raise exception 'deleted page was resurrected'; end if;
end $$;
reset role;

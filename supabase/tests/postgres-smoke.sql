-- Optional PostgreSQL smoke suite without pgTAP. Requires Supabase auth schema,
-- roles and the migration. Runs in a transaction and leaves no test users behind.
\set ON_ERROR_STOP on
begin;
create function pg_temp.assert_true(result boolean, message text) returns void language plpgsql as $$
begin if result is distinct from true then raise exception 'FAILED: %',message; end if; end $$;
create function pg_temp.expect_error(command text, expected text) returns void language plpgsql as $$
begin
  begin execute command;
  exception when others then
    if sqlstate = expected then return; end if;
    raise exception 'Expected SQLSTATE %, got %: %',expected,sqlstate,sqlerrm;
  end;
  raise exception 'Expected SQLSTATE % but command succeeded',expected;
end $$;
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','smoke-alice@example.test'),
 ('22222222-2222-4222-8222-222222222222','smoke-bob@example.test');
insert into public.journeys(id,owner_id,data) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Alice reading","status":"active"}'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','{"id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","ownerId":"22222222-2222-4222-8222-222222222222","title":"Bob reading","status":"active"}');
insert into public.journey_notes(id,owner_id,journey_id,data) values
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','{"text":"Private Bob note"}');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select pg_temp.assert_true((select count(*) from public.journeys)=1,'owner read isolation');
select pg_temp.assert_true((select count(*) from public.journey_notes)=0,'private note isolation');
select pg_temp.expect_error($$insert into public.user_entitlements(owner_id,active,environment) values(auth.uid(),true,'PRODUCTION')$$,'42501');
select pg_temp.expect_error($$insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens) values(auth.uid(),'plan-journey','x',1)$$,'42501');
select pg_temp.expect_error($$update public.journeys set data='{}'$$,'42501');
select pg_temp.expect_error($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000001","entity":"journeys","recordId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","kind":"upsert","baseVersion":1,"payload":{}}')$$,'42501');
select pg_temp.expect_error($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000002","entity":"journey_notes","recordId":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","kind":"upsert","baseVersion":0,"payload":{"id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","journeyId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","text":"Spoof"}}')$$,'42501');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000003","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":1,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Updated title","status":"active"}}')->>'status'='applied','owned update applies');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000003","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":1,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Updated title","status":"active"}}')->>'status'='duplicate','idempotent retry');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000004","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":1,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Stale title","status":"active"}}')->>'status'='conflict','stale version conflict');
select pg_temp.assert_true((select data->>'title' from public.journeys where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')='Updated title','conflict preserves data');
select pg_temp.assert_true(jsonb_array_length(public.pull_sync_changes(0)->'changes')=1,'cursor returns owned committed changes');
select pg_temp.expect_error($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000005","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":null,"payload":{}}')$$,'22023');
select pg_temp.expect_error($$select public.reserve_ai_request(auth.uid(),'plan-journey','x',1,1000)$$,'42501');
select pg_temp.expect_error($$select public.apply_verified_entitlement('forged',auth.uid(),true,now()+interval '1 year','pro','PRODUCTION',now())$$,'42501');

-- Create the remaining three allowed active journeys using the same public RPC.
do $$
declare rid uuid;
begin
  for i in 1..3 loop
    rid := gen_random_uuid();
    perform public.apply_sync_operation(jsonb_build_object('id',gen_random_uuid(),'entity','journeys','recordId',rid,'kind','upsert','baseVersion',0,'payload',jsonb_build_object('id',rid,'ownerId',auth.uid(),'title','Allowed goal','status','active')));
  end loop;
end $$;
select pg_temp.assert_true((select count(*) from public.journeys)=4,'four active journeys allowed');
select pg_temp.expect_error($$select public.apply_sync_operation(jsonb_build_object('id',gen_random_uuid(),'entity','journeys','recordId','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','kind','upsert','baseVersion',0,'payload',jsonb_build_object('id','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','ownerId',auth.uid(),'title','Fifth goal','status','active')))$$,'P0001');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000006","entity":"journeys","recordId":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","kind":"upsert","baseVersion":0,"payload":{"id":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","ownerId":"11111111-1111-4111-8111-111111111111","title":"Archive is allowed","status":"archived"}}')->>'status'='applied','archives do not count');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000007","entity":"progress_entries","recordId":"ffffffff-ffff-4fff-8fff-ffffffffffff","kind":"upsert","baseVersion":0,"payload":{"id":"ffffffff-ffff-4fff-8fff-ffffffffffff","journeyId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","value":2,"minutes":20}}')->>'status'='applied','progress ledger writes');
select pg_temp.expect_error($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000008","entity":"progress_entries","recordId":"ffffffff-ffff-4fff-8fff-ffffffffffff","kind":"upsert","baseVersion":1,"payload":{"id":"ffffffff-ffff-4fff-8fff-ffffffffffff","journeyId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","value":100,"minutes":20}}')$$,'42501');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000009","entity":"progress_entries","recordId":"00000000-ffff-4fff-8fff-ffffffffffff","kind":"upsert","baseVersion":0,"payload":{"id":"00000000-ffff-4fff-8fff-ffffffffffff","journeyId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","value":-1,"minutes":0}}')->>'status'='applied','signed correction appends without overwriting history');
select pg_temp.assert_true(exists(select 1 from jsonb_array_elements(public.pull_sync_changes(5)->'changes') r where r->>'entity'='journeys' and r->'record'->>'id'='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'child-only cursor page supplements its parent');
reset role;
insert into public.user_entitlements(owner_id,active,expires_at,environment) values('11111111-1111-4111-8111-111111111111',true,now()+interval '30 days','PRODUCTION');
select pg_temp.assert_true(public.has_pro('11111111-1111-4111-8111-111111111111'),'verified unexpired production Pro grants access');
set local role authenticated;
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000010","entity":"journeys","recordId":"99999999-9999-4999-8999-999999999999","kind":"upsert","baseVersion":0,"payload":{"id":"99999999-9999-4999-8999-999999999999","ownerId":"11111111-1111-4111-8111-111111111111","title":"Pro fifth active","status":"active"}}')->>'status'='applied','server Pro permits fifth active journey');
reset role;
update public.user_entitlements set expires_at=now()-interval '1 second' where owner_id='11111111-1111-4111-8111-111111111111';
select pg_temp.assert_true(not public.has_pro('11111111-1111-4111-8111-111111111111'),'expired Pro fails closed');
set local role authenticated;
select pg_temp.expect_error($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000011","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":2,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Unselected edit","status":"active"}}')$$,'P0001');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000012","entity":"user_preferences","recordId":"11111111-1111-4111-8111-111111111111","kind":"upsert","baseVersion":0,"payload":{"freeEditableJourneyIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]}}')->>'status'='applied','downgraded user selects owned editable journeys');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000013","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":2,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Selected Free edit","status":"active"}}')->>'status'='applied','selected journey remains editable');
select pg_temp.expect_error($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000014","entity":"journey_notes","recordId":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","kind":"upsert","baseVersion":0,"payload":{"id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","journeyId":"99999999-9999-4999-8999-999999999999","text":"Unselected goal note"}}')$$,'P0001');
select pg_temp.assert_true((select count(*) from public.journeys)=6,'downgrade preserves all active and archived records');
select pg_temp.assert_true(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000015","entity":"journeys","recordId":"99999999-9999-4999-8999-999999999999","kind":"upsert","baseVersion":1,"payload":{"id":"99999999-9999-4999-8999-999999999999","ownerId":"11111111-1111-4111-8111-111111111111","title":"Archived after downgrade","status":"archived"}}')->>'status'='applied','unselected goal can still be archived');
reset role;
set local role service_role;
select pg_temp.assert_true(public.reserve_ai_request('11111111-1111-4111-8111-111111111111','plan-journey','a',12000,100000),'first planning quota reservation');
select pg_temp.assert_true(public.reserve_ai_request('11111111-1111-4111-8111-111111111111','plan-journey','b',12000,100000),'second planning quota reservation');
select pg_temp.assert_true(not public.reserve_ai_request('11111111-1111-4111-8111-111111111111','plan-journey','c',12000,100000),'per-feature Free quota enforced');
select pg_temp.assert_true(not public.reserve_ai_request('22222222-2222-4222-8222-222222222222','plan-journey','d',12000,24000),'global token reservation budget enforced');
select pg_temp.assert_true(public.apply_verified_entitlement('new-current','11111111-1111-4111-8111-111111111111',false,now()-interval '1 day','yearly','PRODUCTION',now()+interval '1 second'),'current authoritative cancellation saved');
select pg_temp.assert_true(public.apply_verified_entitlement('old-stale','11111111-1111-4111-8111-111111111111',true,now()+interval '1 year','yearly','PRODUCTION',now()-interval '1 second'),'old event acknowledged safely');
reset role;
select pg_temp.assert_true(not public.has_pro('11111111-1111-4111-8111-111111111111'),'stale event cannot regrant Pro');
insert into public.user_entitlements(owner_id,active,expires_at,environment) values('22222222-2222-4222-8222-222222222222',true,now()+interval '30 days','SANDBOX');
select pg_temp.assert_true(not public.has_pro('22222222-2222-4222-8222-222222222222'),'sandbox denied by production defaults');
update public.runtime_settings set environment='production',allow_sandbox=true where id=1;
select pg_temp.assert_true(not public.has_pro('22222222-2222-4222-8222-222222222222'),'production still denies sandbox when allow flag alone is true');
update public.runtime_settings set environment='development',allow_sandbox=false where id=1;
select pg_temp.assert_true(not public.has_pro('22222222-2222-4222-8222-222222222222'),'development alone cannot authorize sandbox');
update public.runtime_settings set environment='development',allow_sandbox=true where id=1;
select pg_temp.assert_true(public.has_pro('22222222-2222-4222-8222-222222222222'),'explicit development and sandbox configuration authorizes verified sandbox');
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.assert_true(public.current_pro_access(),'current user RPC follows trusted sandbox policy');
select pg_temp.expect_error($$select * from public.runtime_settings$$,'42501');
select pg_temp.expect_error($$update public.runtime_settings set environment='development',allow_sandbox=true$$,'42501');
do $$
declare rid uuid;
begin
  for i in 1..4 loop
    rid := gen_random_uuid();
    perform public.apply_sync_operation(jsonb_build_object('id',gen_random_uuid(),'entity','journeys','recordId',rid,'kind','upsert','baseVersion',0,'payload',jsonb_build_object('id',rid,'ownerId',auth.uid(),'title','Sandbox verified goal','status','active')));
  end loop;
end $$;
select pg_temp.assert_true((select count(*) from public.journeys)=5,'verified sandbox upgrade supports fifth active journey in isolated development');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select pg_temp.assert_true(not public.current_pro_access(),'current user RPC cannot read another account entitlement');
reset role;
set local role service_role;
select pg_temp.assert_true(public.reserve_ai_request('22222222-2222-4222-8222-222222222222','plan-journey','sandbox-a',12000,100000),'development sandbox receives verified Pro quota first request');
select pg_temp.assert_true(public.reserve_ai_request('22222222-2222-4222-8222-222222222222','plan-journey','sandbox-b',12000,100000),'development sandbox receives verified Pro quota second request');
select pg_temp.assert_true(public.reserve_ai_request('22222222-2222-4222-8222-222222222222','plan-journey','sandbox-c',12000,100000),'development sandbox receives verified Pro quota above Free feature limit');
update public.runtime_settings set environment='production',allow_sandbox=false where id=1;
select pg_temp.expect_error($$delete from public.runtime_settings$$,'42501');
reset role;
select pg_temp.assert_true(not public.has_pro('22222222-2222-4222-8222-222222222222'),'resetting production revokes sandbox server access without deleting data');
reset role;
set local role anon;
select pg_temp.expect_error($$select * from public.journeys$$,'42501');
reset role;
select 'All PostgreSQL multiuser smoke assertions passed.' as evidence;
rollback;

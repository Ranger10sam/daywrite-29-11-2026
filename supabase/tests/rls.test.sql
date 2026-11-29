begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions,pg_catalog;
select plan(16);

insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','alice@example.test'),
 ('22222222-2222-4222-8222-222222222222','bob@example.test');
insert into public.journeys(id,owner_id,data) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Alice reading","status":"active"}'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','{"id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","ownerId":"22222222-2222-4222-8222-222222222222","title":"Bob reading","status":"active"}');
insert into public.journey_notes(id,owner_id,journey_id,data) values
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','{"text":"Private Bob note"}');
insert into public.user_entitlements(owner_id,active,expires_at,environment) values
 ('22222222-2222-4222-8222-222222222222',true,now()+interval '30 days','PRODUCTION');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select is((select count(*) from public.journeys),1::bigint,'Alice only reads her journey');
select is((select count(*) from public.journey_notes),0::bigint,'Alice cannot read Bob notes');
select is((select count(*) from public.user_entitlements),0::bigint,'Alice cannot read Bob entitlement');
select throws_ok($$insert into public.user_entitlements(owner_id,active,environment) values(auth.uid(),true,'PRODUCTION')$$,'42501',null,'Client cannot mint Pro');
select throws_ok($$insert into public.ai_usage(owner_id,feature,request_hash,reserved_tokens) values(auth.uid(),'plan-journey','x',1)$$,'42501',null,'Client cannot forge AI quota');
select throws_ok($$update public.journeys set data='{}'$$,'42501',null,'Client cannot bypass versioned RPC');
select throws_ok($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000001","entity":"journeys","recordId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","kind":"upsert","baseVersion":1,"payload":{}}')$$,'42501','Record unavailable','Cross-owner write blocked');
select throws_ok($$select public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000002","entity":"journey_notes","recordId":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","kind":"upsert","baseVersion":0,"payload":{"id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","journeyId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","text":"Spoof"}}')$$,'42501','Journey unavailable','Child cannot reference another owner journey');
select is(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000003","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":1,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Updated title","status":"active"}}')->>'status','applied','Owned update applies');
select is(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000003","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":1,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Updated title","status":"active"}}')->>'status','duplicate','Retry deduplicates');
select is(public.apply_sync_operation('{"id":"00000000-0000-4000-8000-000000000004","entity":"journeys","recordId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","kind":"upsert","baseVersion":1,"payload":{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","ownerId":"11111111-1111-4111-8111-111111111111","title":"Stale write","status":"active"}}')->>'status','conflict','Stale write explicitly conflicts');
select is((select data->>'title' from public.journeys where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'Updated title','Conflict preserves newer data');
select is(jsonb_array_length(public.pull_sync_changes(0)->'changes'),1,'Sync only returns committed owned changes');
select throws_ok($$select public.reserve_ai_request(auth.uid(),'plan-journey','x',1,1000)$$,'42501',null,'Quota reservation is server only');
select throws_ok($$select public.apply_verified_entitlement('forged',auth.uid(),true,now()+interval '1 year','pro','PRODUCTION',now())$$,'42501',null,'Billing verification is server only');

reset role;
set local role anon;
select throws_ok($$select * from public.journeys$$,'42501',null,'Anonymous cannot read private records');
reset role;
select * from finish();
rollback;

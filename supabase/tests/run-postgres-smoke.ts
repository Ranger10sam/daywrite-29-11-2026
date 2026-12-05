import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

// Real PostgreSQL in WASM, with minimal Auth fixtures rather than a deployed
// Supabase stack. This catches SQL/RLS defects; it cannot prove concurrent
// multi-connection locking, Auth service behavior or production extensions.
const db = new PGlite({ extensions: { pgcrypto } });
try {
  const version = await db.query<{ version: string }>('select version()');
  console.log(version.rows[0].version);
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema extensions;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
    $$;
    grant usage on schema auth,public,extensions to anon,authenticated,service_role;
    grant execute on function auth.uid() to anon,authenticated,service_role;
    alter default privileges in schema public grant all on tables to service_role;
    alter default privileges in schema public grant all on sequences to service_role;
  `);
  await db.exec(await Deno.readTextFile(new URL('../migrations/202611290001_daywrite.sql', import.meta.url)));
  await db.exec(await Deno.readTextFile(new URL('../migrations/202611300001_companion_workspace.sql', import.meta.url)));
  const suite = (await Deno.readTextFile(new URL('./postgres-smoke.sql', import.meta.url))).replace('\\set ON_ERROR_STOP on', '');
  const results = await db.exec(suite);
  const assertions = suite.match(/^select pg_temp\.(assert_true|expect_error)/gm)?.length ?? 0;
  const evidence = results.flatMap(r => r.rows).find(r => 'evidence' in r);
  if (!evidence) throw new Error('SQL suite did not reach completion.');
  console.log(`${assertions} SQL assertions passed. ${evidence.evidence}`);
  const companionSuite=await Deno.readTextFile(new URL('./companion-smoke.sql',import.meta.url));
  await db.exec(companionSuite);
  console.log(`${companionSuite.match(/^select pg_temp\.(assert_true|expect_error)/gm)?.length??0} companion SQL assertions passed.`);
  await db.exec(await Deno.readTextFile(new URL('../migrations/202611300002_google_play.sql',import.meta.url)));
  await db.exec(await Deno.readTextFile(new URL('../migrations/202611300003_provider_testing.sql',import.meta.url)));
  const billingSuite=await Deno.readTextFile(new URL('./google-play-smoke.sql',import.meta.url));
  await db.exec(billingSuite);
  console.log(`${billingSuite.match(/^select pg_temp\.(assert_true|expect_error)/gm)?.length??0} direct Google billing/provider assertions passed.`);
  for (const file of ['202612020001_journal_cloud','202612020002_bound_journal_payload','202612020003_journal_habits','202612040001_journal_plan_access','202612040002_configurable_journal_allowances']) {
    await db.exec(await Deno.readTextFile(new URL('../migrations/'+file+'.sql',import.meta.url)));
  }
  await db.exec(`
    insert into auth.users(id) values ('88888888-8888-4888-8888-888888888888');
    select public.reserve_journal_ai('88888888-8888-4888-8888-888888888888','journal-moment','before-upgrade',100,100000);
  `);
  await db.exec(await Deno.readTextFile(new URL('../migrations/202612040003_journal_account_balances.sql',import.meta.url)));
  const carried = await db.query<{used:number;remaining:number}>(`
    select used,remaining from public.journal_ai_balances
    where owner_id='88888888-8888-4888-8888-888888888888' and feature='moment'
  `);
  if (carried.rows[0]?.used!==1 || carried.rows[0]?.remaining!==2)
    throw new Error('Balance migration did not preserve existing usage.');
  await db.exec("delete from auth.users where id='88888888-8888-4888-8888-888888888888'");
  console.log('Balance migration preserved pre-existing account usage.');
  await db.exec(await Deno.readTextFile(new URL('./journal-plans.sql',import.meta.url)));
  console.log('Journal quotas, refunds, expiry and email access passed.');
  await db.exec(await Deno.readTextFile(new URL('./journal-balances.sql',import.meta.url)));
  console.log('Stored account balances, isolated top-ups, renewal and idempotent refunds passed.');
  await db.exec(await Deno.readTextFile(new URL('../migrations/202612040005_unmeter_journal_recaps.sql',import.meta.url)));
  await db.exec(await Deno.readTextFile(new URL('./unmetered-reflections.sql',import.meta.url)));
  console.log('Weekly access, unmetered recaps and end-of-day scheduling passed.');
  await db.exec(await Deno.readTextFile(new URL('../migrations/202612050001_delivery_experience.sql',import.meta.url)));
  await db.exec(`
    do $$ declare o uuid:=gen_random_uuid(); st text; n integer; begin
      insert into auth.users(id) values(o);
      foreach st in array array['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_CANCELED','SUBSCRIPTION_STATE_CANCELED'] loop
        perform public.record_verified_play_purchase('test-mail',o,true,now()+interval '1 month','pro','PRODUCTION',now(),null,st);
      end loop;
      select count(*) into n from public.claim_play_emails() where owner_id=o;
      if n<>2 or exists(select from public.claim_play_emails() where owner_id=o) then raise exception 'Unexpected email claims'; end if;
      perform public.claim_upgrade_reminders();
      for i in 1..2 loop
        perform public.seed_journal_week(o,jsonb_build_array(jsonb_build_object('ownerId',o,'date','2026-11-23','id',o)),
          jsonb_build_array(jsonb_build_object('kind','definition','ownerId',o,'date','2026-11-23','id',o)));
      end loop;
      if (select count(*) from public.journal_cloud_pages where owner_id=o)<>1 or
         (select count(*) from public.journal_habit_records where owner_id=o)<>1 then raise exception 'Duplicate sample data'; end if;
      delete from auth.users where id=o;
    end $$;
  `);
  console.log('Billing email transitions, retry leases and upgrade claim query passed.');
  await db.exec(await Deno.readTextFile(new URL('../migrations/202612050002_remove_delivery_test_controls.sql',import.meta.url)));
  if ((await db.query("select to_regprocedure('public.seed_journal_week(uuid,jsonb,jsonb)') as seed")).rows[0].seed !== null)
    throw new Error('Sample data seeding is still available.');
} finally { await db.close(); }

import { playEntitlement,accountHash } from './google-play.ts';
import {constantTimeEqual} from './billing.ts';
function assert(value:unknown,message='Assertion failed'):asserts value{if(!value)throw new Error(message);}
const now=Date.parse('2026-11-30T12:00:00Z');
const fixture=(state='SUBSCRIPTION_STATE_ACTIVE',expiry='2027-11-30T12:00:00Z',extra={})=>({subscriptionState:state,acknowledgementState:'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',externalAccountIdentifiers:{obfuscatedExternalAccountId:'a'.repeat(64)},lineItems:[{productId:'daywrite_pro',expiryTime:expiry,offerDetails:{basePlanId:'monthly'}}],...extra});
const status=(raw:unknown)=>playEntitlement(raw,['daywrite_pro'],['monthly','yearly'],now);
Deno.test('direct Google lifecycle allows active/grace/cancelled only through verified expiry',()=>{
 for(const state of ['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED'])assert(status(fixture(state)).active);
 for(const state of ['SUBSCRIPTION_STATE_PENDING','SUBSCRIPTION_STATE_PAUSED','SUBSCRIPTION_STATE_ON_HOLD','SUBSCRIPTION_STATE_EXPIRED','SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED'])assert(!status(fixture(state)).active);
 assert(!status(fixture('SUBSCRIPTION_STATE_ACTIVE','2026-11-29T12:00:00Z')).active);
});
Deno.test('Google verification retains sandbox and acknowledgement provenance',()=>{
 assert(status(fixture(undefined,undefined,{testPurchase:{}})).environment==='SANDBOX');
 assert(status(fixture()).environment==='PRODUCTION');
 assert(status(fixture(undefined,undefined,{acknowledgementState:'ACKNOWLEDGEMENT_STATE_PENDING'})).acknowledge);
 assert(!status(fixture('SUBSCRIPTION_STATE_PENDING',undefined,{acknowledgementState:'ACKNOWLEDGEMENT_STATE_PENDING'})).acknowledge);
});
Deno.test('unexpected products and base plans cannot produce access',()=>{
 for(const raw of [fixture(undefined,undefined,{lineItems:[{productId:'other',expiryTime:'2027-11-30T12:00:00Z',offerDetails:{basePlanId:'monthly'}}]}),fixture(undefined,undefined,{lineItems:[{productId:'daywrite_pro',expiryTime:'2027-11-30T12:00:00Z',offerDetails:{basePlanId:'unknown'}}]})]){let threw=false;try{status(raw);}catch{threw=true;}assert(threw);}
});
 Deno.test('pending subscriptions without an expiry remain unacknowledged and inactive',()=>{const result=status(fixture('SUBSCRIPTION_STATE_PENDING',undefined,{lineItems:[{productId:'daywrite_pro',offerDetails:{basePlanId:'monthly'}}]}));assert(!result.active&&!result.acknowledge&&result.expiresAt===null);});
Deno.test('account binding is a stable one-way SHA-256 identity',async()=>{const a=await accountHash('11111111-1111-4111-8111-111111111111');assert(/^[a-f0-9]{64}$/.test(a));assert(a===await accountHash('11111111-1111-4111-8111-111111111111'));assert(a!==await accountHash('22222222-2222-4222-8222-222222222222'));});
Deno.test('constant-time secret comparison rejects altered or empty secrets',async()=>{assert(await constantTimeEqual('same','same'));assert(!await constantTimeEqual('same','different'));assert(!await constantTimeEqual('','same'));});

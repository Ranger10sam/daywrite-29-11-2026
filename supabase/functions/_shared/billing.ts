import { z } from 'zod';
import { adminClient, env, HttpError } from './http.ts';
import { signOfflineEntitlement } from './offline-entitlement.ts';
import { accountHash, fetchPlayPurchase, playEntitlement, acknowledgePlay } from './google-play.ts';
const csv=(name:string)=>env(name).split(',').map(x=>x.trim()).filter(Boolean);

export async function verifyPlayToken(ownerId:string,token:string){
  const admin=adminClient();
  const verifiedAt=new Date().toISOString();
  const {data:known,error:lookupError}=await admin.from('play_purchases').select('owner_id').eq('purchase_token',token).maybeSingle();
  if(lookupError)throw new HttpError(503,'Purchase history is unavailable.');
  if(known&&known.owner_id!==ownerId)throw new HttpError(409,'This purchase belongs to another DayWrite account. Sign in to that account to restore.');
  const raw=await fetchPlayPurchase(token);
  if(!raw&&!known)throw new HttpError(400,'Google Play did not recognize this subscription.');
  const status=raw?playEntitlement(raw,csv('GOOGLE_PLAY_PRODUCT_IDS'),csv('GOOGLE_PLAY_BASE_PLAN_IDS')):{state:null,active:false,expiresAt:null,product:null,environment:'PRODUCTION',accountId:undefined,acknowledge:false,linkedToken:undefined};
  if(raw&&status.accountId!==await accountHash(ownerId))throw new HttpError(409,'The Google purchase is not bound to this DayWrite account.');
  const {error}=await admin.rpc('record_verified_play_purchase',{p_state:status.state,p_token:token,p_owner:ownerId,p_active:status.active,p_expires:status.expiresAt,p_product:status.product,p_environment:status.environment,p_verified:verifiedAt,p_linked:status.linkedToken??null});
  if(error)throw new HttpError(503,'Verified subscription status could not be saved.');
  if(status.acknowledge&&status.product)await acknowledgePlay(token,status.product);
  return status;
}
export async function refreshEntitlement(ownerId:string,_eventId:string,token?:string){
  if(!z.uuid().safeParse(ownerId).success)throw new HttpError(400,'A registered account is required.');
  if(token)await verifyPlayToken(ownerId,token);
  const admin=adminClient();
  const {data:owned,error}=await admin.from('play_purchases').select('purchase_token').eq('owner_id',ownerId).is('superseded_by',null).order('verified_at',{ascending:false}).limit(30);
  if(error)throw new HttpError(503,'Purchase history could not be read.');
  for(const purchase of owned??[])if(purchase.purchase_token!==token)await verifyPlayToken(ownerId,purchase.purchase_token);
  const {data:row,error:rowError}=await admin.from('user_entitlements').select('active,expires_at,verified_at,environment,provider').eq('owner_id',ownerId).maybeSingle();
  if(rowError)throw new HttpError(503,'Subscription status could not be read.');
  const active=Boolean(row?.provider==='google_play'&&row.active&&row.expires_at&&Date.parse(row.expires_at)>Date.now());
  const productionActive=active&&row?.environment==='PRODUCTION';
  let offlineTicket;
  try{offlineTicket=await signOfflineEntitlement({ownerId,pro:productionActive,verifiedAt:row?.verified_at??new Date().toISOString(),subscriptionExpiresAt:row?.expires_at??null},Deno.env.get('OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8'));}
  catch{console.error(JSON.stringify({event:'offline_entitlement_signing_unavailable'}));}
  return {updated:true,active:productionActive,expiresAt:row?.expires_at??null,...(offlineTicket?{offlineTicket}:{})};
}
export async function constantTimeEqual(actual:string,expected:string):Promise<boolean>{
 const encoder=new TextEncoder();const a=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(actual)));const b=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(expected)));let result=0;for(let i=0;i<a.length;i++)result|=a[i]^b[i];return result===0;
}

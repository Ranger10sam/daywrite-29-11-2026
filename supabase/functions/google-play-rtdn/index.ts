import {z} from 'zod';
import {adminClient,env,handler,HttpError,readJson} from '../_shared/http.ts';
import {verifyGooglePushJwt,fetchPlayPurchase,playEntitlement} from '../_shared/google-play.ts';
import {verifyPlayToken} from '../_shared/billing.ts';
const notice=z.object({packageName:z.string(),testNotification:z.unknown().optional(),subscriptionNotification:z.object({purchaseToken:z.string().min(1).max(4096),notificationType:z.number()}).optional(),voidedPurchaseNotification:z.object({purchaseToken:z.string().min(1).max(4096)}).optional()});
Deno.serve(handler(async request=>{
 const authorization=request.headers.get('Authorization')??'';
 if(!authorization.startsWith('Bearer '))throw new HttpError(401,'Authenticated Pub/Sub push required.');
 await verifyGooglePushJwt(authorization.slice(7),env('GOOGLE_PLAY_RTDN_AUDIENCE'),env('GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT_EMAIL'));
 const envelope=z.object({message:z.object({data:z.string().max(40000),messageId:z.string().max(200)})}).parse(await readJson(request,65536));
 const event=notice.parse(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(envelope.message.data),x=>x.charCodeAt(0)))));
 if(event.packageName!==env('GOOGLE_PLAY_PACKAGE_NAME'))throw new HttpError(400,'Unexpected application package.');
 if(event.testNotification)return {received:true};
 const token=event.subscriptionNotification?.purchaseToken??event.voidedPurchaseNotification?.purchaseToken;
 if(!token)return {received:true};
 const admin=adminClient();const {data:known,error}=await admin.from('play_purchases').select('owner_id').eq('purchase_token',token).maybeSingle();
 if(error)throw new HttpError(503,'Purchase lookup unavailable.');
 let ownerId=known?.owner_id;
 if(!ownerId){
  const raw=await fetchPlayPurchase(token);if(!raw)return {received:true};
  const status=playEntitlement(raw,env('GOOGLE_PLAY_PRODUCT_IDS').split(',').map(x=>x.trim()),env('GOOGLE_PLAY_BASE_PLAN_IDS').split(',').map(x=>x.trim()));
  if(!status.accountId)return {received:true};
  const {data:account,error:accountError}=await admin.from('play_billing_accounts').select('owner_id').eq('account_hash',status.accountId).maybeSingle();
  if(accountError)throw new HttpError(503,'Purchase account lookup unavailable.');ownerId=account?.owner_id;
 }
 // Deleted app accounts are never recreated by subscription notifications.
 if(ownerId)await verifyPlayToken(ownerId,token);
 return {received:true};
}));

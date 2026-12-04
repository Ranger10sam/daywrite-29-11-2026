import { z } from 'zod';
import { env, HttpError, readJson } from './http.ts';
const encoder=new TextEncoder();
export const b64url=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=(value:string)=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
export async function accountHash(owner:string){return b64hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(owner))));}
const b64hex=(bytes:Uint8Array)=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const googleTokens = new Map<string, {value:string;until:number}>();
export async function googleAccessToken(
  secretName = 'GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64',
  scope = 'https://www.googleapis.com/auth/androidpublisher',
){
  const cacheKey = secretName + ':' + scope;
  const access = googleTokens.get(cacheKey);
  if(access&&access.until>Date.now()+60000)return access.value;
  const credentials=z.object({client_email:z.email(),private_key:z.string().min(100)}).parse(JSON.parse(new TextDecoder().decode(decode(env(secretName)))));
  const now=Math.floor(Date.now()/1000);
  const header=b64url(encoder.encode(JSON.stringify({alg:'RS256',typ:'JWT'})));
  const payload=b64url(encoder.encode(JSON.stringify({iss:credentials.client_email,scope,aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600})));
  const keyBytes=decode(credentials.private_key.replace(/-----[^-]+-----/g,'').replace(/\s/g,''));
  const key=await crypto.subtle.importKey('pkcs8',keyBytes.buffer,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const signature=new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(`${header}.${payload}`)));
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:`${header}.${payload}.${b64url(signature)}`}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new HttpError(503,'Google service authentication is unavailable.');
  const token=z.object({access_token:z.string().min(10),expires_in:z.number().positive()}).parse(await response.json());
  googleTokens.set(cacheKey,{value:token.access_token,until:Date.now()+Math.min(3600,token.expires_in)*1000});return token.access_token;
}
const PlaySchema=z.object({subscriptionState:z.string(),acknowledgementState:z.string(),testPurchase:z.object({}).nullish(),externalAccountIdentifiers:z.object({obfuscatedExternalAccountId:z.string().optional()}).optional(),linkedPurchaseToken:z.string().optional(),lineItems:z.array(z.object({productId:z.string(),expiryTime:z.iso.datetime({offset:true}).optional(),offerDetails:z.object({basePlanId:z.string(),offerId:z.string().optional()}).optional()})).max(50)});
export function playEntitlement(raw:unknown,products:string[],plans:string[],now=Date.now()){
  const data=PlaySchema.parse(raw);
  const items=data.lineItems.filter(x=>products.includes(x.productId)&&!!x.offerDetails&&plans.includes(x.offerDetails.basePlanId)).sort((a,b)=>Date.parse(b.expiryTime??'1970-01-01T00:00:00Z')-Date.parse(a.expiryTime??'1970-01-01T00:00:00Z'));
  if(!items.length)throw new HttpError(400,'This purchase is not a configured Daywrite subscription.');
  const item=items[0]!;
  const active=['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED'].includes(data.subscriptionState)&&Date.parse(item.expiryTime!)>now;
  return {state:data.subscriptionState,active,expiresAt:item.expiryTime??null,product:item.productId,basePlan:item.offerDetails!.basePlanId,environment:data.testPurchase!=null?'SANDBOX':'PRODUCTION',accountId:data.externalAccountIdentifiers?.obfuscatedExternalAccountId,acknowledge:active&&data.acknowledgementState==='ACKNOWLEDGEMENT_STATE_PENDING',linkedToken:data.linkedPurchaseToken};
}
export async function fetchPlayPurchase(token:string){
  const response=await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(env('GOOGLE_PLAY_PACKAGE_NAME'))}/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`,{headers:{Authorization:`Bearer ${await googleAccessToken()}`},signal:AbortSignal.timeout(12000)});
  if(response.status===404||response.status===410)return null;
  if(!response.ok)throw new HttpError(503,'Google Play purchase verification is unavailable.');
  return readJson(new Request('https://internal.invalid',{method:'POST',headers:{'Content-Type':'application/json'},body:response.body}),131072);
}
export async function acknowledgePlay(token:string,product:string){
  const response=await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(env('GOOGLE_PLAY_PACKAGE_NAME'))}/purchases/subscriptions/${encodeURIComponent(product)}/tokens/${encodeURIComponent(token)}:acknowledge`,{method:'POST',headers:{Authorization:`Bearer ${await googleAccessToken()}`,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new HttpError(503,'Purchase verification succeeded but acknowledgement needs a retry. Use Restore purchases.');
}
let googleKeys:{keys:(JsonWebKey&{kid?:string})[];until:number;fetched:number}|undefined;
export async function verifyGooglePushJwt(jwt:string,audience:string,email:string,now=Date.now()){
  if(jwt.length>16000)throw new HttpError(401,'Invalid push identity.');
  const parts=jwt.split('.');if(parts.length!==3)throw new HttpError(401,'Invalid push identity.');
  const header=z.object({alg:z.literal('RS256'),kid:z.string().max(200)}).parse(JSON.parse(new TextDecoder().decode(decode(parts[0]!))));
  if(!googleKeys||googleKeys.until<now||!googleKeys.keys.some(k=>k.kid===header.kid)&&googleKeys.fetched<now-60000){
    const response=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(10000)});if(!response.ok)throw new HttpError(503,'Push identity verification unavailable.');
    const keys=z.object({keys:z.array(z.record(z.string(),z.unknown())).max(20)}).parse(await response.json()).keys as (JsonWebKey&{kid?:string})[];
    googleKeys={keys,until:now+3600000,fetched:now};
  }
  const jwk=googleKeys.keys.find(k=>k.kid===header.kid);if(!jwk)throw new HttpError(401,'Unknown push identity key.');
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]!).buffer,encoder.encode(`${parts[0]}.${parts[1]}`)))throw new HttpError(401,'Push signature invalid.');
  const claims=z.object({iss:z.enum(['accounts.google.com','https://accounts.google.com']),aud:z.string(),email:z.string(),email_verified:z.literal(true),exp:z.number(),iat:z.number()}).parse(JSON.parse(new TextDecoder().decode(decode(parts[1]!))));
  if(claims.aud!==audience||claims.email!==email||claims.exp*1000<=now||claims.iat*1000>now+60000||claims.exp-claims.iat>3700)throw new HttpError(401,'Push identity invalid or expired.');
}

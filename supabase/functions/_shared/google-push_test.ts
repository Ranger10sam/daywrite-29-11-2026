import {b64url,verifyGooglePushJwt} from './google-play.ts';
const encode=(value:unknown)=>b64url(new TextEncoder().encode(JSON.stringify(value)));
Deno.test('Google Pub/Sub push verifies signature, issuer, account, audience and expiry',async()=>{
 const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'google-test-key'};const now=Date.now();const iat=Math.floor(now/1000);
 const claims={iss:'https://accounts.google.com',aud:'https://project.supabase.co/functions/v1/google-play-rtdn',email:'push@example.iam.gserviceaccount.com',email_verified:true,iat,exp:iat+3600};
 const sign=async(value:unknown)=>{const body=`${encode({alg:'RS256',kid:jwk.kid})}.${encode(value)}`;return `${body}.${b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(body))))}`;};
 const fetchBefore=globalThis.fetch;globalThis.fetch=()=>Promise.resolve(Response.json({keys:[jwk]}));
 try{
  await verifyGooglePushJwt(await sign(claims),claims.aud,claims.email,now);
  for(const invalid of [{...claims,aud:'https://attacker.example'},{...claims,email:'someone@example.test'},{...claims,exp:iat-1},{...claims,email_verified:false},{...claims,iss:'https://attacker.example'}]){
   let denied=false;try{await verifyGooglePushJwt(await sign(invalid),claims.aud,claims.email,now);}catch{denied=true;}if(!denied)throw new Error('Invalid push identity accepted');
  }
  const valid=await sign(claims);let denied=false;try{await verifyGooglePushJwt(valid.slice(0,-4)+'AAAA',claims.aud,claims.email,now);}catch{denied=true;}if(!denied)throw new Error('Tampered signature accepted');
 }finally{globalThis.fetch=fetchBefore;}
});

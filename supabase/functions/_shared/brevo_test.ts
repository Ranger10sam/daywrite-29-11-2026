import {verifyEmailHook,authEmails,emailIdempotencyKey} from './brevo.ts';
const assert=(value:unknown)=>{if(!value)throw new Error('Assertion failed');};
const payload={user:{email:'reader@example.test'},email_data:{email_action_type:'signup',token_hash:'hashed-token',redirect_to:'daywrite://auth/callback'}};
Deno.test('Brevo auth email links use trusted Supabase origin and exact allowlisted redirect',()=>{
 const messages=authEmails(payload,'https://project.supabase.co',['daywrite://auth/callback']);assert(messages.length===1);assert(messages[0].textContent.includes('https://project.supabase.co/auth/v1/verify?'));assert(messages[0].textContent.includes('token=hashed-token'));assert(messages[0].to==='reader@example.test');
 let denied=false;try{authEmails({...payload,email_data:{...payload.email_data,redirect_to:'https://attacker.example'}},'https://project.supabase.co',['daywrite://auth/callback']);}catch{denied=true;}assert(denied);
});
Deno.test('secure email-change maps each token hash to its documented recipient',()=>{
 const messages=authEmails({user:{email:'old@example.test',new_email:'new@example.test'},email_data:{email_action_type:'email_change',token:'111111',token_hash:'new-address-hash',token_new:'222222',token_hash_new:'current-address-hash',redirect_to:'daywrite://auth/callback'}},'https://project.supabase.co',['daywrite://auth/callback']);
 assert(messages.length===2);assert(messages[0].to==='old@example.test'&&messages[0].textContent.includes('token=current-address-hash'));assert(messages[1].to==='new@example.test'&&messages[1].textContent.includes('token=new-address-hash'));
});
Deno.test('signed email hook rejects tampering, expired timestamps and unsigned requests',async()=>{
 const secret=crypto.getRandomValues(new Uint8Array(32));const encoded=btoa(String.fromCharCode(...secret));const now=Date.now();const timestamp=String(Math.floor(now/1000));const text=JSON.stringify(payload);const id='hook-test';
 const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`${id}.${timestamp}.${text}`)))));
 const headers=new Headers({'webhook-id':id,'webhook-timestamp':timestamp,'webhook-signature':`v1,${signature}`});await verifyEmailHook(text,headers,`v1,whsec_${encoded}`,now);
 for(const [body,h,time] of [[text+' ',headers,now],[text,headers,now+360000],[text,new Headers(),now]] as const){let denied=false;try{await verifyEmailHook(body,h,encoded,time);}catch{denied=true;}assert(denied);}
});
Deno.test('email retry idempotency identifiers are stable UUIDs and recipient-specific',async()=>{const a=await emailIdempotencyKey('hook-test',0);assert(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-a[a-f0-9]{3}-[a-f0-9]{12}$/.test(a));assert(a===await emailIdempotencyKey('hook-test',0));assert(a!==await emailIdempotencyKey('hook-test',1));});

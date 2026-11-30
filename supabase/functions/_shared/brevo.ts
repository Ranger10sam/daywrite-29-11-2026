import {z} from 'zod';
import {HttpError} from './http.ts';
const encoder=new TextEncoder();
export async function verifyEmailHook(payload:string,headers:Headers,secret:string,now=Date.now()){
 const id=headers.get('webhook-id');const timestamp=headers.get('webhook-timestamp');const signature=headers.get('webhook-signature');
 if(!id||!timestamp||!signature||!/^\d+$/.test(timestamp)||Math.abs(now-Number(timestamp)*1000)>300000)throw new HttpError(401,'Invalid or expired email hook.');
 const clean=secret.replace(/^v1,whsec_/,'').replace(/^whsec_/,'');
 const bytes=Uint8Array.from(atob(clean),x=>x.charCodeAt(0));if(bytes.length<32)throw new HttpError(503,'Email hook verification is not configured.');
 const key=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const data=encoder.encode(`${id}.${timestamp}.${payload}`);
 for(const part of signature.split(' ')){const [version,value]=part.split(',');if(version!=='v1'||!value)continue;try{if(await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(value),x=>x.charCodeAt(0)),data))return;}catch{/* Reject malformed signatures without disclosing payloads. */}}
 throw new HttpError(401,'Email hook signature invalid.');
}
const Hook=z.object({user:z.object({email:z.email(),new_email:z.email().optional()}),email_data:z.object({email_action_type:z.string(),token:z.string().default(''),token_hash:z.string().default(''),token_new:z.string().default(''),token_hash_new:z.string().default(''),redirect_to:z.string().default('')})});
export type AuthEmail={to:string;subject:string;textContent:string};
export async function emailIdempotencyKey(id:string,index:number){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(`${id}:${index}`)));const h=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
export function authEmails(raw:unknown,supabaseUrl:string,allowedRedirects:string[]):AuthEmail[]{
 const {user,email_data:e}=Hook.parse(raw);
 const base=new URL(supabaseUrl);if(base.protocol!=='https:'&&!['localhost','127.0.0.1','host.docker.internal'].includes(base.hostname))throw new HttpError(503,'Invalid authentication origin.');
 const redirect=e.redirect_to||allowedRedirects[0];if(!redirect||!allowedRedirects.includes(redirect))throw new HttpError(400,'Unapproved authentication redirect.');
 const link=(hash:string,type:string)=>{if(!hash)throw new HttpError(400,'Authentication email has no verification token.');const url=new URL('/auth/v1/verify',base);url.searchParams.set('token',hash);url.searchParams.set('type',type);url.searchParams.set('redirect_to',redirect);return url.toString();};
 const mail=(to:string,subject:string,text:string):AuthEmail=>({to,subject,textContent:`${text}\n\nIf you did not request this, you can ignore this email.\n\nDaywrite`});
 if(e.email_action_type==='reauthentication'){if(!/^\d{6,10}$/.test(e.token))throw new HttpError(400,'Invalid verification code.');return [mail(user.email,'Your Daywrite verification code',`Your one-time verification code is ${e.token}.`)];}
 if(e.email_action_type==='email_change'){
  if(!user.new_email)throw new HttpError(400,'New email address is missing.');
  const results:AuthEmail[]=[];
  if(e.token_hash_new&&e.token_new)results.push(mail(user.email,'Confirm your Daywrite email change',`Confirm changing your current email:\n${link(e.token_hash_new,'email_change')}`));
  results.push(mail(user.new_email,'Confirm your new Daywrite email',`Confirm your new email:\n${link(e.token_hash,'email_change')}`));return results;
 }
 const types:Record<string,string>={signup:'Confirm your Daywrite account',recovery:'Reset your Daywrite password',magiclink:'Sign in to Daywrite',invite:'Your Daywrite invitation',email:'Confirm your Daywrite email'};
 if(types[e.email_action_type])return [mail(user.email,types[e.email_action_type]!,`${types[e.email_action_type]}:\n${link(e.token_hash,e.email_action_type)}`)];
 if(e.email_action_type.endsWith('_notification'))return [mail(user.email,'Daywrite account security notice','A security-related change was made to your Daywrite account. If this was not you, reset your password and contact support.')];
 throw new HttpError(400,'Unsupported authentication email type.');
}

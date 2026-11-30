import {adminClient,authenticated,handler,readJson,HttpError} from '../_shared/http.ts';
import {z} from 'zod';
Deno.serve(handler(async request=>{
 await authenticated(request);z.object({}).strict().parse(await readJson(request,1024));
 const {data,error}=await adminClient().from('runtime_settings').select('environment,allow_sandbox,dev_ai_daily_limit,dev_ai_feature_limit').eq('id',1).single();
 if(error)throw new HttpError(503,'Apply the latest database migrations before testing.');
 const has=(name:string)=>Boolean(Deno.env.get(name)?.trim());
 return {environment:data.environment,sandboxAllowed:data.environment==='development'&&data.allow_sandbox,
  aiConfigured:Deno.env.get('AI_PROVIDER')==='remote'&&(has('OPENAI_API_KEY')||has('AI_API_KEY')),
  emailConfigured:['BREVO_API_KEY','BREVO_SENDER_EMAIL','SEND_EMAIL_HOOK_SECRET','AUTH_EMAIL_REDIRECT_ALLOWLIST'].every(has),
  billingConfigured:['GOOGLE_PLAY_PACKAGE_NAME','GOOGLE_PLAY_PRODUCT_IDS','GOOGLE_PLAY_BASE_PLAN_IDS','GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64'].every(has),
  rtdnConfigured:['GOOGLE_PLAY_RTDN_AUDIENCE','GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT_EMAIL'].every(has),
  offlineSigningConfigured:has('OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8'),
  note:'These are configuration-presence checks, not proof of delivery, provider access or a successful purchase.'};
}));

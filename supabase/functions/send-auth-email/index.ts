import {brandedEmail} from '../_shared/branded-email.ts';
import {env,HttpError} from '../_shared/http.ts';
import {verifyEmailHook,authEmails,emailIdempotencyKey} from '../_shared/brevo.ts';
Deno.serve(async request=>{
 if(request.method!=='POST')return new Response(null,{status:405});
 try{
  const reader=request.body?.getReader();if(!reader)throw new HttpError(400,'Missing request body.');let length=0;const chunks:Uint8Array[]=[];
  for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>65536){await reader.cancel();throw new HttpError(413,'Email hook is too large.');}chunks.push(value);}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const payload=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  await verifyEmailHook(payload,request.headers,env('SEND_EMAIL_HOOK_SECRET'));
  const messages=authEmails(JSON.parse(payload),env('SUPABASE_URL'),env('AUTH_EMAIL_REDIRECT_ALLOWLIST').split(',').map(x=>x.trim()).filter(Boolean));
  const webhookId=request.headers.get('webhook-id')!;
  await Promise.all(messages.map(async(message,index)=>{
   const [body,link]=message.textContent.split("\n\n")[0]!.split("\n");
   const template=brandedEmail(message.subject,"Your account",[{label:"",text:body!,link}],"If you didn’t request this change, you can ignore this email.");
   const response=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':env('BREVO_API_KEY'),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({sender:{email:env('BREVO_SENDER_EMAIL'),name:Deno.env.get('BREVO_SENDER_NAME')||'Daywrite'},to:[{email:message.to}],subject:message.subject,htmlContent:template.htmlContent,textContent:message.textContent,headers:{idempotencyKey:await emailIdempotencyKey(webhookId,index)}}),signal:AbortSignal.timeout(4500)});
   if(!response.ok){
    // Brevo reports duplicate idempotency keys as 400/409; only that specific code is success.
    const result=await response.json().catch(()=>({}));if(result.code!=='duplicate_parameter')throw new HttpError(503,'Authentication email could not be delivered. Retry shortly.');
   }
  }));
  return Response.json({},{headers:{'Cache-Control':'no-store'}});
 }catch(error){const status=error instanceof HttpError?error.status:400;return Response.json({error:{http_code:status,message:error instanceof HttpError?error.message:'Invalid authentication email request.'}},{status,headers:{'Cache-Control':'no-store'}});}
});

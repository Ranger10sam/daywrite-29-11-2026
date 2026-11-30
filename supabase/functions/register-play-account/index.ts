import { adminClient,authenticated,handler,readJson,HttpError } from '../_shared/http.ts';
import {accountHash} from '../_shared/google-play.ts';
import {z} from 'zod';
Deno.serve(handler(async request=>{
 const {user}=await authenticated(request);z.object({}).strict().parse(await readJson(request,1024));
 const accountId=await accountHash(user.id);
 const {error}=await adminClient().from('play_billing_accounts').upsert({owner_id:user.id,account_hash:accountId},{onConflict:'owner_id'});
 if(error)throw new HttpError(503,'Purchase identity could not be registered.');return {accountId};
}));

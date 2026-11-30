import { z } from 'zod';
import { refreshEntitlement } from '../_shared/billing.ts';
import { adminClient, authenticated, handler, HttpError, readJson } from '../_shared/http.ts';

Deno.serve(handler(async request => {
  const { user } = await authenticated(request);
  const body=z.object({purchaseToken:z.string().min(1).max(4096).optional()}).strict().parse(await readJson(request, 8192));
  const { data: allowed, error } = await adminClient().rpc('reserve_billing_refresh', { p_owner: user.id });
  if (error) throw new HttpError(503, 'Subscription verification is unavailable.');
  if (!allowed) throw new HttpError(429, 'Please wait a minute before refreshing your subscription again.');
  return refreshEntitlement(user.id, `refresh:${crypto.randomUUID()}`,body.purchaseToken);
}));

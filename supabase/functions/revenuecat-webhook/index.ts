import { z } from 'zod';
import { constantTimeEqual, refreshEntitlement } from '../_shared/billing.ts';
import { adminClient, env, handler, HttpError, readJson } from '../_shared/http.ts';

const eventSchema = z.object({ event: z.object({
  id: z.string().min(1).max(200), type: z.string().max(80),
  app_user_id: z.string().max(200).optional(),
  transferred_from: z.array(z.string().max(200)).max(30).optional(),
  transferred_to: z.array(z.string().max(200)).max(30).optional(),
}) });

Deno.serve(handler(async request => {
  if (!(await constantTimeEqual(request.headers.get('Authorization') ?? '', env('REVENUECAT_WEBHOOK_SECRET')))) throw new HttpError(401, 'Webhook authentication failed.');
  const { event } = eventSchema.parse(await readJson(request, 65536));
  if (event.type === 'TEST') return { received: true };
  const users = [...new Set([event.app_user_id, ...(event.transferred_from ?? []), ...(event.transferred_to ?? [])]
    .filter((id): id is string => Boolean(id) && z.uuid().safeParse(id).success))];
  if (users.length === 0) throw new HttpError(400, 'Bind purchases to a registered Daywrite account.');
  const admin = adminClient();
  for (const ownerId of users) {
    const { data, error } = await admin.auth.admin.getUserById(ownerId);
    // A Play subscription can outlive deletion of its Daywrite account. Do not
    // recreate a deleted user or endlessly retry a foreign-key failure.
    if (error?.status === 404) continue;
    if (error || !data.user) throw new HttpError(503, 'Account lookup is temporarily unavailable.');
    await refreshEntitlement(ownerId, `${event.id}:${ownerId}`);
  }
  return { received: true };
}));

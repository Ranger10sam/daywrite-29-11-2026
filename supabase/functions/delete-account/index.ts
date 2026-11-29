import { z } from 'zod';
import { adminClient, authenticated, handler, HttpError, readJson } from '../_shared/http.ts';

Deno.serve(handler(async request => {
  const { user, token } = await authenticated(request);
  z.object({ confirmation: z.literal('DELETE') }).strict().parse(await readJson(request, 1024));
  // Require a freshly authenticated session for irreversible account deletion.
  // getUser() above verifies this exact JWT. Only then inspect its signed AMR
  // claim; iat/refresh time and another device's last_sign_in_at are insufficient.
  const claims = z.object({ sub: z.uuid(), amr: z.array(z.object({ method: z.string(), timestamp: z.number() })).default([]) })
    .parse(JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))));
  const signedInAt = Math.max(0, ...claims.amr.filter(amr => ['password', 'otp', 'oauth', 'totp', 'magiclink'].includes(amr.method)).map(amr => amr.timestamp * 1000));
  if (claims.sub !== user.id || !signedInAt || Date.now() - signedInAt > 10 * 60000 || signedInAt > Date.now() + 30000) throw new HttpError(403, 'Sign in again before deleting your account.');
  const { error } = await adminClient().auth.admin.deleteUser(user.id, false);
  if (error) throw new HttpError(503, 'Account deletion could not be completed. Please try again.');
  // All private records cascade from auth.users. Google Play subscriptions must
  // still be cancelled through Play; deleting an account does not cancel billing.
  return { deleted: true };
}));

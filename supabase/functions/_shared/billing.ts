import { z } from 'zod';
import { adminClient, env, HttpError } from './http.ts';
import { signOfflineEntitlement } from './offline-entitlement.ts';

const nullableDate = z.string().datetime({ offset: true }).nullable().optional();
const subscriberSchema = z.object({ subscriber: z.object({
  entitlements: z.record(z.string(), z.object({ expires_date: nullableDate, product_identifier: z.string().optional() })),
  subscriptions: z.record(z.string(), z.object({
    expires_date: nullableDate, grace_period_expires_date: nullableDate,
    refunded_at: nullableDate, is_sandbox: z.boolean(),
  })).default({}),
}) });

export function subscriberEntitlement(response: unknown, now = Date.now()) {
  const { subscriber } = subscriberSchema.parse(response);
  const entitlement = subscriber.entitlements.pro;
  const product = entitlement?.product_identifier;
  const subscription = product ? subscriber.subscriptions[product] : undefined;
  let expiresAt = entitlement?.expires_date ?? null;
  // RevenueCat's verified grace period keeps access while Play retries billing.
  // A missing/revoked entitlement or refunded purchase still fails closed.
  const grace = subscription?.grace_period_expires_date;
  if (expiresAt && grace && Date.parse(grace) > Date.parse(expiresAt)) expiresAt = grace;
  const active = Boolean(entitlement && subscription && !subscription.refunded_at && expiresAt && Date.parse(expiresAt) > now);
  return { active, expiresAt, product: product ?? null, environment: subscription?.is_sandbox ? 'SANDBOX' : 'PRODUCTION' };
}

export async function refreshEntitlement(ownerId: string, eventId: string) {
  if (!z.uuid().safeParse(ownerId).success) throw new HttpError(400, 'A registered account is required.');
  // Timestamp before the query, so a slower older verification cannot overwrite
  // a later-started lookup. Webhook event order never directly grants access.
  const verifiedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(ownerId)}`, {
      headers: { Authorization: `Bearer ${env('REVENUECAT_SECRET_API_KEY')}`, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new HttpError(503, 'Subscription verification is temporarily unavailable.');
    const raw = await response.text();
    if (raw.length > 131072) throw new HttpError(502, 'Invalid subscription response.');
    const { active, expiresAt: expiry, product, environment } = subscriberEntitlement(JSON.parse(raw));
    const { data, error } = await adminClient().rpc('apply_verified_entitlement', {
      p_event: eventId, p_owner: ownerId, p_active: active, p_expires: expiry,
      p_product: product, p_environment: environment, p_verified: verifiedAt,
    });
    if (error) throw new HttpError(503, 'Subscription status could not be saved.');
    const productionActive = active && environment === 'PRODUCTION';
    let offlineTicket;
    try {
      offlineTicket = await signOfflineEntitlement({ ownerId, pro: productionActive, verifiedAt, subscriptionExpiresAt: expiry }, Deno.env.get('OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8'));
    } catch {
      // A missing/invalid optional offline signer never invalidates a genuine
      // HTTPS entitlement lookup. Offline access simply remains unavailable.
      console.error(JSON.stringify({ event: 'offline_entitlement_signing_unavailable' }));
    }
    return { updated: Boolean(data), active: productionActive, expiresAt: expiry, ...(offlineTicket ? { offlineTicket } : {}) };
  } finally { clearTimeout(timer); }
}
export async function constantTimeEqual(actual: string, expected: string): Promise<boolean> {
  // Fixed-length digests avoid length-dependent byte comparisons.
  const encoder = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(actual)));
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(expected)));
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a[i] ^ b[i];
  return result === 0;
}

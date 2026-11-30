import { z } from 'zod';

export const OFFLINE_ENTITLEMENT_MAX_AGE_MS = 48 * 60 * 60 * 1000;
export const offlineClaimsSchema = z.object({
  version: z.literal(1), sub: z.uuid(), pro: z.boolean(),
  verifiedAt: z.string().datetime(), expiresAt: z.string().datetime(),
  aud: z.literal('daywrite-google-play-offline-v1'),
}).strict();
export type OfflineTicket = { payload: string; signature: string };
type VerifiedStatus = { ownerId: string; pro: boolean; verifiedAt: string; subscriptionExpiresAt: string | null };

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function privateKeyBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length > 5500) throw new Error('Invalid offline signing key format.');
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}
export function offlineClaims(status: VerifiedStatus) {
  const verified = Date.parse(status.verifiedAt);
  const subscriptionExpiry = status.subscriptionExpiresAt ? Date.parse(status.subscriptionExpiresAt) : NaN;
  if (!Number.isFinite(verified)) throw new Error('A server verification timestamp is required.');
  // A positive ticket can never survive the verified subscription/grace expiry.
  const pro = status.pro && Number.isFinite(subscriptionExpiry) && subscriptionExpiry > verified;
  const expiry = pro ? Math.min(subscriptionExpiry, verified + OFFLINE_ENTITLEMENT_MAX_AGE_MS) : verified + OFFLINE_ENTITLEMENT_MAX_AGE_MS;
  return offlineClaimsSchema.parse({
    version: 1, sub: status.ownerId, pro, verifiedAt: new Date(verified).toISOString(),
    expiresAt: new Date(expiry).toISOString(), aud: 'daywrite-google-play-offline-v1',
  });
}

/** Standard Ed25519 over the exact decoded UTF-8 payload bytes. No custom crypto. */
export async function signOfflineEntitlement(status: VerifiedStatus, pkcs8Base64?: string): Promise<OfflineTicket | undefined> {
  if (!pkcs8Base64) return undefined;
  const claims = offlineClaims(status);
  const bytes = new TextEncoder().encode(JSON.stringify(claims));
  const key = await crypto.subtle.importKey('pkcs8', privateKeyBytes(pkcs8Base64), { name: 'Ed25519' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, bytes));
  return { payload: base64Url(bytes), signature: base64Url(signature) };
}

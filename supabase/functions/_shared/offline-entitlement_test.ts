import { offlineClaims, OFFLINE_ENTITLEMENT_MAX_AGE_MS, signOfflineEntitlement } from './offline-entitlement.ts';
function assert(value: unknown): asserts value { if (!value) throw new Error('Assertion failed'); }
const ownerId = '11111111-1111-4111-8111-111111111111';
const verifiedAt = '2026-11-29T12:00:00.000Z';
const now = Date.parse(verifiedAt);
const status = { ownerId, pro: true, verifiedAt, subscriptionExpiresAt: '2027-01-01T00:00:00.000Z' };
function decode(value: string) { return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); }
function base64(bytes: ArrayBuffer) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }

Deno.test('offline ticket lifetime is capped to 48h and the actual subscription expiry', () => {
  const claims = offlineClaims(status);
  assert(Date.parse(claims.expiresAt) - now === OFFLINE_ENTITLEMENT_MAX_AGE_MS);
  const expiry = new Date(now + 60000).toISOString();
  assert(offlineClaims({ ...status, subscriptionExpiresAt: expiry }).expiresAt === expiry);
  assert(!offlineClaims({ ...status, subscriptionExpiresAt: null }).pro);
  assert(!offlineClaims({ ...status, subscriptionExpiresAt: '2026-11-28T12:00:00.000Z' }).pro);
  assert(!offlineClaims({ ...status, pro: false }).pro);
});
Deno.test('offline signer is optional and malformed configured keys fail closed', async () => {
  assert(await signOfflineEntitlement(status) === undefined);
  let rejected = false;
  try { await signOfflineEntitlement(status, 'not a key'); } catch { rejected = true; }
  assert(rejected);
});
Deno.test('standard Ed25519 signs exact payload bytes and rejects tampering or another key', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const privateBase64 = base64(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const ticket = await signOfflineEntitlement(status, privateBase64);
  assert(ticket);
  const bytes = decode(ticket.payload);
  const signature = decode(ticket.signature);
  assert(await crypto.subtle.verify('Ed25519', pair.publicKey, signature, bytes));
  const payload = JSON.parse(new TextDecoder().decode(bytes));
  assert(payload.sub === ownerId && payload.aud === 'daywrite-google-play-offline-v1' && payload.version === 1);
  bytes[0] ^= 1;
  assert(!(await crypto.subtle.verify('Ed25519', pair.publicKey, signature, bytes)));
  const other = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']) as CryptoKeyPair;
  assert(!(await crypto.subtle.verify('Ed25519', other.publicKey, signature, decode(ticket.payload))));
});

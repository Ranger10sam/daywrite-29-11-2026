import { constantTimeEqual, subscriberEntitlement } from './billing.ts';
function assert(value: unknown): asserts value { if (!value) throw new Error('Assertion failed'); }
const now = Date.parse('2026-11-29T12:00:00Z');
function fixture(expiry: string | null, extra: Record<string, unknown> = {}) {
  return { subscriber: { entitlements: { pro: { expires_date: expiry, product_identifier: 'daywrite-yearly' } }, subscriptions: { 'daywrite-yearly': { expires_date: expiry, is_sandbox: false, ...extra } } } };
}
Deno.test('billing status uses verified expiry, handles cancellation through period end and rejects refunds', () => {
  const future = '2027-11-29T12:00:00Z';
  assert(subscriberEntitlement(fixture(future), now).active);
  assert(!subscriberEntitlement(fixture('2026-11-28T12:00:00Z'), now).active);
  assert(!subscriberEntitlement(fixture(future, { refunded_at: '2026-11-29T11:00:00Z' }), now).active);
  assert(!subscriberEntitlement(fixture(null), now).active);
});
Deno.test('verified billing grace period preserves access and sandbox remains distinguishable', () => {
  const grace = '2026-12-02T12:00:00Z';
  const result = subscriberEntitlement(fixture('2026-11-28T12:00:00Z', { grace_period_expires_date: grace }), now);
  assert(result.active && result.expiresAt === grace);
  assert(subscriberEntitlement(fixture(grace, { is_sandbox: true }), now).environment === 'SANDBOX');
  assert(!subscriberEntitlement({ subscriber: { entitlements: {}, subscriptions: {} } }, now).active);
});
Deno.test('webhook authorization comparison rejects missing, truncated and modified secrets', async () => {
  assert(await constantTimeEqual('Bearer development-test', 'Bearer development-test'));
  assert(!(await constantTimeEqual('', 'Bearer development-test')));
  assert(!(await constantTimeEqual('Bearer development-testx', 'Bearer development-test')));
});

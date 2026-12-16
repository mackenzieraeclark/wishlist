import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, safeEqual } from './logic.ts';

const U = '77777777-7777-4777-8777-777777777777';
const NOW = 1_800_000_000_000;
const ev = (o: object) => ({ event: { type: 'RENEWAL', app_user_id: U, event_timestamp_ms: NOW - 5, expiration_at_ms: NOW + 86_400_000, entitlement_ids: ['plus'], ...o } });

test('purchase / renewal activates', () => {
  assert.deepEqual(decide(ev({ type: 'INITIAL_PURCHASE' }), NOW), { action: 'apply', userId: U, active: true, eventMs: NOW - 5 });
  assert.equal((decide(ev({}), NOW) as any).active, true);
});
test('cancellation stays active until the paid period ends', () => {
  assert.equal((decide(ev({ type: 'CANCELLATION' }), NOW) as any).active, true);
  assert.equal((decide(ev({ type: 'CANCELLATION', expiration_at_ms: NOW - 1 }), NOW) as any).active, false);
});
test('billing issue keeps access during the grace period, expiration removes it', () => {
  assert.equal((decide(ev({ type: 'BILLING_ISSUE' }), NOW) as any).active, true);
  assert.equal((decide(ev({ type: 'EXPIRATION', expiration_at_ms: NOW + 999 }), NOW) as any).active, false);
});
test('lifetime (no expiry) is active', () => assert.equal((decide(ev({ type: 'NON_RENEWING_PURCHASE', expiration_at_ms: null }), NOW) as any).active, true));
test('finds the supabase id among aliases when app_user_id is anonymous', () => {
  const r = decide(ev({ app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', U] }), NOW) as any;
  assert.equal(r.userId, U);
});
test('ignores what it cannot act on', () => {
  const why = (b: any) => (decide(b, NOW) as any).reason;
  assert.match(why(ev({ app_user_id: '$RCAnonymousID:abc', aliases: [] })), /no supabase/);
  assert.match(why(ev({ entitlement_ids: ['pro'] })), /other entitlement/);
  assert.match(why(ev({ type: 'TEST' })), /test/);
  assert.match(why(ev({ type: 'TRANSFER' })), /transfer/);
  assert.match(why(ev({ event_timestamp_ms: undefined })), /event time/);
  assert.match(why({}), /no event/);
  assert.match(why(null), /no event/);
});
test('safeEqual', () => { assert.ok(safeEqual('abc', 'abc')); assert.ok(!safeEqual('abc', 'abd')); assert.ok(!safeEqual('abc', 'abcd')); });

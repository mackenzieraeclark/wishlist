import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages, chunk, deadTokens, failedCount } from './logic.ts';

const n = (id: string, user_id: string) => ({ id, user_id, title: 'T', body: 'B', data: { listId: 'L' } });

test('one message per notification per device; users without devices are skipped', () => {
  const m = buildMessages([n('1', 'u1'), n('2', 'u2'), n('3', 'u3')], { u1: ['tokA', 'tokB', 'tokA'], u2: ['tokC'] });
  assert.deepEqual(m.map((x) => x.to), ['tokA', 'tokB', 'tokC']);
  assert.equal(m[0].channelId, 'default');
  assert.deepEqual(m[0].data, { listId: 'L' });
});
test('chunks of 100', () => assert.deepEqual(chunk(Array.from({ length: 205 }, (_, i) => i)).map((c) => c.length), [100, 100, 5]));
test('dead tokens come from DeviceNotRegistered tickets only, matched by position', () => {
  const msgs = ['a', 'b', 'c', 'd'].map((to) => ({ to }) as any);
  const tickets = [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'error', details: { error: 'MessageRateExceeded' } }, { status: 'error', details: { error: 'DeviceNotRegistered' } }];
  assert.deepEqual(deadTokens(msgs, tickets), ['b', 'd']);
  assert.equal(failedCount(tickets), 1);
  assert.deepEqual(deadTokens(msgs, []), []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { itemToRow, rowToItem, listToRow, rowToList, diffMaps, isUuid, uuid } from './mappers.ts';

test('item round trip', () => {
  const i = { id: uuid(), listId: uuid(), title: 'Shoe', brand: 'Nike', url: 'https://n.com', imageUrl: null, price: 99.5, currency: 'USD', note: '8', status: 'wanted' as const, archived: false, addedAt: 1_700_000_000_000 };
  const back = rowToItem(itemToRow(i));
  assert.deepEqual(back, i);
});
test('list rows never carry server-owned fields', () => {
  const row = listToRow({ id: uuid(), name: 'A', kind: 'general', visibility: 'public', code: 'XXXXXX', archived: false, sentAt: 5, createdAt: 1 });
  assert.ok(!('access_code' in row) && !('sent_at' in row));
  assert.equal(rowToList({ ...row, access_code: 'ABC234', sent_at: null }).code, 'ABC234');
});
test('uuid is valid v4', () => { for (let n = 0; n < 50; n++) assert.ok(isUuid(uuid())); assert.ok(!isUuid('abc123'));});
test('diffMaps', () => {
  assert.deepEqual(diffMaps({ a: '1', b: '2', c: '3' }, { a: '1', b: 'x', d: '4' }), { upserts: ['b', 'd'], deletes: ['c'] });
});

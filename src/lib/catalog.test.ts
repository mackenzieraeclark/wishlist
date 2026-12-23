import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BRANDS } from './catalog.ts';

test('web/brands.js matches the app catalog (run `npm run gen:web-brands` if this fails)', () => {
  const src = readFileSync(new URL('../../web/brands.js', import.meta.url), 'utf8');
  const map = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1));
  assert.deepEqual(map, Object.fromEntries(BRANDS.map((b) => [b.id, b.name])));
});

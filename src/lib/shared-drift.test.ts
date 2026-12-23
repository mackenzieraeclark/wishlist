import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('edge-function copy of the parser matches src/lib (run `npm run gen:shared` if this fails)', () => {
  const a = readFileSync(new URL('./linkPreview.ts', import.meta.url), 'utf8');
  const b = readFileSync(new URL('../../supabase/functions/_shared/linkPreview.ts', import.meta.url), 'utf8');
  assert.equal(b, a);
});

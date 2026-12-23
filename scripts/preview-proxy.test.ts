import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createProxy } from './preview-proxy.ts';

const page = `<head><meta property="og:title" content="Atom Hoody"><meta property="og:image" content="/i.jpg"><meta property="product:price:amount" content="249"></head>`;
const deps = {
  resolve: async (h: string) => { if (h === 'shop.com') return ['93.184.216.34']; if (h === 'evil.com') return ['10.0.0.1']; throw new Error('NXDOMAIN'); },
  fetch: async (u: string) => (u === 'https://shop.com/p/1' ? new Response(page, { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 })),
};
const srv = createProxy(deps as any);
await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
after(() => { srv.close(); srv.closeAllConnections(); });
const get = (path: string, origin?: string) => fetch(base + path, { headers: origin ? { Origin: origin } : {} });
const q = (u: string) => `/preview?url=${encodeURIComponent(u)}`;

test('returns title, image and price for a product page', async () => {
  const r = await get(q('https://shop.com/p/1'), 'http://localhost:8081');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:8081');
  assert.deepEqual(await r.json(), { url: 'https://shop.com/p/1', title: 'Atom Hoody', imageUrl: 'https://shop.com/i.jpg', price: 249, currency: null, brand: 'Shop' });
});
test('refuses internal targets', async () => {
  for (const u of ['http://127.0.0.1/', 'http://169.254.169.254/latest', 'https://evil.com/x', 'file:///etc/passwd', 'http://localhost:8787/preview']) {
    const r = await get(q(u), 'http://localhost:8081');
    assert.equal(r.status, 400, u);
    assert.equal((await r.json()).error, u.startsWith('file') ? 'invalid_url' : 'blocked');
  }
});
test('other websites cannot use your proxy', async () => {
  const r = await get(q('https://shop.com/p/1'), 'https://attacker.example');
  assert.equal(r.status, 403);
  assert.equal(r.headers.get('access-control-allow-origin'), null);
});
test('upstream failures are reported, unknown routes 404', async () => {
  const r = await get(q('https://shop.com/missing'), 'http://localhost:8081');
  assert.equal(r.status, 502);
  assert.equal((await r.json()).error, 'http_error');
  assert.equal((await get('/nope')).status, 404);
});

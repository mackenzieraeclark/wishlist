// Browser test: static site + mocked Supabase REST, with the real CSP from vercel.json applied.
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { join, extname } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const WEB = new URL('..', import.meta.url).pathname;
const T = 'a'.repeat(32), PRIV = 'b'.repeat(32);
const items = [
  { id: 'i1', title: 'Court Sneaker', brand: 'Nike', url: 'https://nike.com/x', imageUrl: null, price: 110, currency: 'USD', note: "Women's 8" },
  { id: 'i2', title: 'Insulated Hoody', brand: "Arc'teryx", url: 'https://arcteryx.com/y', imageUrl: null, price: 349, currency: 'USD', note: '' },
  { id: 'i3', title: '<img src=x onerror="window.__xss=1">Mug', brand: 'Evil', url: 'javascript:window.__xss=2', imageUrl: 'javascript:alert(1)', price: 18.5, currency: 'USD', note: '' },
];
const view = (code) => ({ code, listName: 'Birthday', ownerName: 'Nicole', ownerHandle: 'nicole', ships: { name: 'Nicole C', line1: '1 Main St', line2: '', city: 'Austin', region: 'TX', postal: '78701', country: 'US', phone: '' }, items });

const calls = []; let failNext = 0;
const mock = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const fn = req.url.split('/rpc/')[1]; const b = body ? JSON.parse(body) : {};
    calls.push({ fn, b, apikey: req.headers.apikey });
    const send = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (fn === 'get_shared') {
      if (b.p_token === T) return send(view(T));
      if (b.p_token === PRIV) return send(!b.p_code ? { error: 'code_required' } : b.p_code.toUpperCase() === 'ABC234' ? view(PRIV) : { error: 'bad_code' });
      return send({ error: 'not_found' });
    }
    if (fn === 'fulfil_share') { if (failNext-- > 0) return send({ message: 'boom' }, 500); return send({ purchased: b.p_purchased, declined: b.p_declined, alreadyTaken: [] }); }
    send({}, 404);
  });
}).listen(0);
const mockOrigin = `http://localhost:${mock.address().port}`;

const csp = JSON.parse(readFileSync(WEB + 'vercel.json', 'utf8')).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value.replace('https://*.supabase.co', mockOrigin);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const site = http.createServer((req, res) => {
  let p = new URL(req.url, 'http://x').pathname;
  if (p.startsWith('/s/')) p = '/s.html';
  if (p === '/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`window.WISHLIST_CONFIG={supabaseUrl:'${mockOrigin}',supabaseAnonKey:'anon-key',appScheme:'wishlist'}`); }
  const f = join(WEB, p === '/' ? 'index.html' : p);
  if (!existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[extname(f)] ?? 'text/plain', 'Content-Security-Policy': csp });
  res.end(readFileSync(f));
}).listen(0);
const base = `http://localhost:${site.address().port}`;

const browser = await chromium.launch();
let n = 0; const ok = (m) => console.log(`ok ${++n} - ${m}`);
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const pg = await ctx.newPage();
  const problems = [];
  pg.on('console', (m) => { if (m.type() === 'error' && !/status of 500/.test(m.text())) problems.push(m.text()); });
  pg.on('pageerror', (e) => problems.push(String(e)));
  return { pg, problems };
}
try {
  // 1. normal flow
  { const { pg, problems } = await page();
    await pg.goto(`${base}/s/${T}`);
    await pg.waitForSelector('h1:text("Birthday")');
    assert.equal(await pg.locator('.row').count(), 3);
    assert.match(await pg.locator('#total').innerText(), /\$477\.50/);
    assert.match(await pg.locator('.card').innerText(), /1 Main St/);
    assert.equal(calls.at(-1).apikey, 'anon-key');
    if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT, fullPage: true });
    ok('list renders with ships-to and total');

    assert.equal(await pg.evaluate(() => window.__xss), undefined);
    assert.equal(await pg.locator('.row a[href^="javascript"]').count(), 0);
    assert.match(await pg.locator('.title').nth(2).innerText(), /<img src=x/);
    ok('hostile item data is shown as text, javascript: links dropped');

    await pg.locator('.row').nth(1).getByText('Remove').click();
    assert.match(await pg.locator('#total').innerText(), /\$128\.50/);
    ok('removing an item updates the total');

    pg.on('dialog', (d) => d.accept());
    failNext = 1;
    await pg.locator('#finish').click();
    await pg.waitForSelector('#finish:not([disabled])');           // failed once, button restored
    await pg.locator('#finish').click();
    await pg.waitForSelector('h1:text("Thank you")');
    const f = calls.filter((c) => c.fn === 'fulfil_share');
    assert.equal(f.length, 2); assert.equal(f[0].b.p_key, f[1].b.p_key);
    assert.deepEqual(f[1].b.p_purchased, ['i1', 'i3']); assert.deepEqual(f[1].b.p_declined, ['i2']);
    ok('finish sends purchased/declined; retry reuses the same idempotency key');
    assert.deepEqual(problems, []); ok('no console or CSP errors'); }

  // 2. private list
  { const { pg } = await page();
    await pg.goto(`${base}/s/${PRIV}`);
    await pg.waitForSelector('h1:text("Private list")');
    await pg.fill('input', 'WRONG1'); await pg.click('text=Open list');
    await pg.waitForSelector('text=That code is not right');
    await pg.fill('input', 'abc234'); await pg.click('text=Open list');
    await pg.waitForSelector('h1:text("Birthday")');
    ok('private list: wrong code rejected, right code opens'); }

  // 3. bad link, deep-link query form
  { const { pg } = await page();
    await pg.goto(`${base}/s/${'c'.repeat(32)}`);
    await pg.waitForSelector('text=no longer active');
    await pg.goto(`${base}/s.html`);
    await pg.waitForSelector('text=isn’t valid');
    await pg.goto(`${base}/s.html?t=${T}`);
    await pg.waitForSelector('h1:text("Birthday")');
    assert.match(await pg.locator('.banner a').getAttribute('href'), new RegExp(`^wishlist://s\\?t=${T}$`));
    ok('unknown token, missing token, ?t= form, open-in-app link'); }
} finally { await browser.close(); mock.close(); site.close(); }

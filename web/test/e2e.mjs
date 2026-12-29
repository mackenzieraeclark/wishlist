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
const hrs = (h) => new Date(Date.now() - h * 36e5).toISOString();
const modQueue = [
  { id: 'r1', createdAt: hrs(30), reason: '<img src=x onerror="window.__xss=5"> rude name', status: 'open', note: null, resolvedAt: null, reporter: 'eve_e',
    target: { id: 't1', handle: 'dan.d', name: 'Dan <b>D</b>', public: true, suspended: false, reportsOpen: 2, reportsTotal: 3, lists: [{ name: 'Birthday', items: ['Shoes', '<script>window.__xss=6</script>'] }] } },
  { id: 'r2', createdAt: hrs(2), reason: 'spam', status: 'open', note: null, resolvedAt: null, reporter: null,
    target: { id: 't2', handle: 'spam.z', name: '', public: true, suspended: false, reportsOpen: 1, reportsTotal: 1, lists: [] } },
];
let removedPhoto = null;
const mock = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const fn = req.url.split('/rpc/')[1]; const b = body ? JSON.parse(body) : {};
    calls.push({ fn, b, apikey: req.headers.apikey, auth: req.headers.authorization, url: req.url });
    const send = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/auth/v1/otp') return send({});
    if (req.url === '/auth/v1/verify') return b.token === '123456' ? send({ access_token: b.email.startsWith('mod') ? 'mod-jwt' : 'user-jwt' }) : send({ msg: 'Token has expired or is invalid' }, 403);
    if (fn === 'is_moderator') return send(req.headers.authorization === 'Bearer mod-jwt');
    if (fn && fn.startsWith('mod_') && req.headers.authorization !== 'Bearer mod-jwt') return send({ message: 'not a moderator' }, 403);
    if (fn === 'mod_list_reports') return send(modQueue.filter((r) => r.status === b.p_status));
    if (fn === 'mod_avatar') return send('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    if (fn === 'mod_remove_avatar') { removedPhoto = b.p_target; return send(null); }
    if (fn === 'mod_resolve_report') { const r = modQueue.find((x) => x.id === b.p_id); r.status = b.p_outcome; r.note = b.p_note; r.resolvedAt = new Date().toISOString(); return send(null, 200); }
    if (fn === 'mod_set_suspended') { modQueue.forEach((r) => { if (r.target.id === b.p_target) { r.target.suspended = b.p_suspended; if (b.p_suspended) { r.target.public = false; if (r.status === 'open') r.status = 'actioned'; } } }); return send(null, 200); }
    if (fn === 'preview_group_invite') return send(b.p_token === 'tokenAAAAAAAAAAAAAAAA' ? { groupName: 'Flat <b>4</b>', kind: 'shared', ownerName: 'Ana', memberCount: 3, full: false } : null);
    if (fn === 'get_shared') {
      if (b.p_token === T) return send(view(T));
      if (b.p_token === PRIV) return send(!b.p_code ? { error: 'code_required' } : b.p_code.toUpperCase() === 'ABC234' ? view(PRIV) : { error: 'bad_code' });
      return send({ error: 'not_found' });
    }
    if (fn === 'get_public_profile') {
      if (b.p_handle === 'nick.c') return send({ name: 'Nick <b>C</b>', handle: 'nick.c', avatar: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==', brands: ['arcteryx', 'unknownbrand'],
        lists: [{ id: 'l1', name: 'Christmas', kind: 'holiday', items: [
          { id: 'p1', title: 'Wool Sweater', brand: 'J.Crew', url: 'https://jcrew.com/x', imageUrl: null, price: 168, currency: 'USD', note: 'M, navy' },
          { id: 'p2', title: '<img src=x onerror="window.__xss=3">', brand: 'Evil', url: 'javascript:window.__xss=4', imageUrl: 'javascript:alert(1)', price: null, currency: 'USD', note: '' }] }, { id: 'l2', name: 'Empty one', kind: 'general', items: [] }] });
      return send(null);                                   // unknown, hidden or blocked all look the same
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
  if (p.startsWith('/u/')) p = '/u.html';
  if (p.startsWith('/g/')) p = '/g.html';
  if (p === '/mod') p = '/mod.html';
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
  pg.on('console', (m) => { if (m.type() === 'error' && !/status of (500|403)/.test(m.text())) problems.push(m.text()); });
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

  // 4. public profile
  { const { pg, problems } = await page();
    await pg.goto(`${base}/u/Nick.C`);
    await pg.waitForSelector('h1');
    assert.equal(await pg.locator('h1').innerText(), 'Nick <b>C</b>');       // shown literally, not parsed as HTML
    assert.equal(await pg.locator('h1 b').count(), 0);
    assert.deepEqual(await pg.locator('.chip').allInnerTexts(), ["Arc'teryx", 'unknownbrand']);
    assert.match(await pg.locator('h2').nth(1).innerText(), /christmas · 2/i);
    assert.equal(await pg.locator('.row').count(), 2);
    assert.match(await pg.locator('.row').first().innerText(), /Wool Sweater[\s\S]*\$168\.00 · M, navy/);
    assert.equal(await pg.locator('.row a[href^="javascript"]').count(), 0);
    assert.equal(await pg.evaluate(() => window.__xss), undefined);
    assert.equal(await pg.locator('.row a').count(), 1);
    assert.match(await pg.locator('.banner a').getAttribute('href'), /^wishlist:\/\/u\/nick\.c$/);
    assert.equal(await pg.locator('img.avatar').count(), 1);                  // the photo shows only because the server sent it
    assert.ok(!(await pg.content()).includes('Buy'));                         // profiles are browse-only, no purchasing
    if (process.env.SHOT2) await pg.screenshot({ path: process.env.SHOT2, fullPage: true });
    assert.equal(calls.at(-1).b.p_handle, 'nick.c');                          // lowercased before the request
    assert.deepEqual(problems, []);
    ok('profile: brands, lists, links; hostile data inert; no CSP errors'); }
  { const { pg } = await page();
    await pg.goto(`${base}/u/nobody`);
    await pg.waitForSelector('text=Profile not found');
    await pg.goto(`${base}/u/a`);                                             // too short: rejected without a request
    const before = calls.length;
    await pg.waitForSelector('text=isn’t valid');
    assert.equal(calls.length, before);
    await pg.goto(`${base}/u.html?h=%3Cscript%3E`);
    await pg.waitForSelector('text=isn’t valid');
    ok('profile: unknown/hidden, malformed handles never reach the server'); }

  // group invite landing page: previews, never reveals members, hands off to the app
  { const { pg, problems } = await page();
    await pg.goto(`${base}/g/tokenAAAAAAAAAAAAAAAA`);
    await pg.waitForSelector('h1');
    assert.equal(await pg.locator('h1').innerText(), 'Flat <b>4</b>');
    assert.equal(await pg.locator('h1 b').count(), 0);
    assert.match(await pg.locator('.btn').getAttribute('href'), /^wishlist:\/\/g\?t=tokenAAAAAAAAAAAAAAAA$/);
    await pg.goto(`${base}/g/nopenopenopenopenope`);
    await pg.waitForSelector('text=isn’t valid any more');
    const before = calls.length;
    await pg.goto(`${base}/g/short`);
    await pg.waitForSelector('text=isn’t valid');
    assert.equal(calls.length, before);
    assert.deepEqual(problems, []);
    ok('group invite page: preview, invalid and malformed tokens'); }

  // 5. moderation
  { const { pg, problems } = await page();
    await pg.goto(`${base}/mod`);
    await pg.waitForSelector('h1:text("Moderation")');
    await pg.fill('input[type=email]', 'someone@example.com'); await pg.click('text=Email me a code');
    await pg.fill('input[aria-label=Code]', '000000'); await pg.click('button:text("Sign in")');
    await pg.waitForSelector('[role=alert]');                                  // wrong code is shown, not swallowed
    await pg.fill('input[aria-label=Code]', '123456'); await pg.click('button:text("Sign in")');
    await pg.waitForSelector('text=not a moderator');                          // a normal user gets nothing
    assert.equal(calls.filter((c) => c.fn === 'mod_list_reports').length, 0);
    await pg.fill('input[type=email]', 'mod@example.com'); await pg.click('text=Email me a code');
    await pg.fill('input[aria-label=Code]', '123456'); await pg.click('button:text("Sign in")');
    await pg.waitForSelector('.modcard');
    assert.equal(await pg.locator('.modcard').count(), 2);
    assert.equal(await pg.locator('.modcard').first().locator('.title').innerText(), 'Dan <b>D</b> @dan.d');   // literal text, not HTML
    assert.equal(await pg.locator('.modcard b, .modcard img, .modcard script').count(), 0);
    assert.equal(await pg.evaluate(() => window.__xss), undefined);
    assert.match(await pg.locator('.modcard').first().innerText(), /Waiting 30h[\s\S]*reported by @eve_e[\s\S]*2 open reports/i);
    assert.match(await pg.locator('.modcard').nth(1).innerText(), /a deleted account/i);
    assert.equal(calls.filter((c) => c.fn === 'mod_list_reports').at(-1).auth, 'Bearer mod-jwt');   // acts as the signed-in user, not the anon key
    if (process.env.SHOT3) await pg.screenshot({ path: process.env.SHOT3, fullPage: true });
    // dismiss the second report with a note
    await pg.locator('.modcard').nth(1).locator('input.note').fill('just spam, no content');
    await pg.locator('.modcard').nth(1).locator('button:text("Dismiss")').click();
    await pg.waitForFunction(() => document.querySelectorAll('.modcard').length === 1);
    assert.deepEqual(calls.filter((c) => c.fn === 'mod_resolve_report').at(-1).b, { p_id: 'r2', p_outcome: 'dismissed', p_note: 'just spam, no content' });
    // photos are not fetched until asked; removing one needs a second tap
    assert.equal(calls.filter((c) => c.fn === 'mod_avatar').length, 0);
    await pg.locator('.modcard').first().locator('button:text("Show profile photo")').click();
    await pg.waitForSelector('.modcard img.avatar');
    await pg.locator('.modcard').first().locator('button:text("Remove photo")').click();
    assert.equal(removedPhoto, null);
    await pg.locator('.modcard').first().locator('button:text("Tap again to confirm")').click();
    await pg.waitForFunction(() => document.querySelectorAll('.modcard').length >= 1);
    assert.equal(removedPhoto, 't1');
    // suspending needs a second tap
    const sus = pg.locator('.modcard').first().locator('button:text("Suspend account")');
    await sus.click();
    assert.equal(calls.filter((c) => c.fn === 'mod_set_suspended').length, 0);
    await pg.locator('.modcard').first().locator('button:text("Tap again to confirm")').click();
    await pg.waitForSelector('text=No open reports');
    assert.deepEqual(calls.filter((c) => c.fn === 'mod_set_suspended').at(-1).b, { p_target: 't1', p_suspended: true, p_note: '' });
    await pg.click('button:text("Actioned")');
    await pg.waitForSelector('.modcard');
    assert.match(await pg.locator('.modcard').first().innerText(), /Suspended/);
    await pg.click('button:text("Dismissed")');
    await pg.waitForSelector('text=just spam, no content');
    assert.deepEqual(problems, []);
    ok('moderation: sign-in gate, hostile text inert, dismiss with note, two-tap suspend, history tabs, no CSP errors'); }
} finally { await browser.close(); mock.close(); site.close(); }

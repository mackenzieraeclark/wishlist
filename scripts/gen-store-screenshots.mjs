// Renders the store screenshots from the REAL app running in a browser, with demo data, then frames them with a headline.
//   1. EXPO_OFFLINE=1 CI=1 EXPO_PUBLIC_LINK_PROXY=http://127.0.0.1:8787 npx expo start --web --port 8102
//      (FRAME_ONLY=1 skips the app and just re-frames the raw shots already in TMPDIR_SHOTS)
//   2. node --experimental-strip-types --no-warnings scripts/gen-store-screenshots.mjs
// Writes store/ios/*.png (1320x2868, App Store 6.9"), store/android/*.png (1080x2160, Play) and store/feature-graphic.png (1024x500).
// Product pictures are abstract grey placeholders drawn here, not real product photos. Replace with simulator shots before launch if you can.
import http from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname;
const { chromium } = createRequire(root + 'package.json')('playwright');
const { createProxy } = await import(root + 'scripts/preview-proxy.ts');
const APP = process.env.APP_URL || 'http://localhost:8102';
mkdirSync(root + 'store/ios', { recursive: true }); mkdirSync(root + 'store/android', { recursive: true });
const TMP = process.env.TMPDIR_SHOTS || '/tmp';

// ---- abstract placeholder "pictures" (served for https://cdn.fakeshop.com/<n>.svg) ----
const shapes = [
  (f) => `<circle cx="100" cy="100" r="46" fill="${f}"/>`,
  (f) => `<rect x="58" y="52" width="84" height="96" rx="10" fill="${f}"/>`,
  (f) => `<path d="M60 150V96a40 40 0 0 1 80 0v54z" fill="${f}"/>`,
  (f) => `<polygon points="100,48 150,148 50,148" fill="${f}"/>`,
  (f) => `<rect x="52" y="78" width="96" height="48" rx="24" fill="${f}"/>`,
  (f) => `<path d="M70 60h60l12 88H58z" fill="${f}"/>`,
];
const svgFor = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f4f4"/><stop offset="1" stop-color="#dcdcdc"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/>${shapes[n % shapes.length]('#b9b9b9')}</svg>`;
const img = (n) => `https://cdn.fakeshop.com/${n}.svg`;

// ---- demo data ----
const now = Date.now(), day = 864e5;
const L = (id, name, kind, vis, sent) => ({ id, name, kind, visibility: vis, code: 'ABC234', archived: false, sentAt: sent ? now - day : null, createdAt: now - 10 * day + (+id.slice(1)) });
const I = (id, list, brand, title, price, status, k, n) => ({ id, listId: list, brand, title, url: 'https://example.com/' + id, imageUrl: img(n), price, currency: 'USD', note: '', status, archived: false, addedAt: now - k * 1000 });
const state = {
  profile: { name: 'Sam Lee', handle: 'sam.lee', isPremium: true, profilePublic: true, address: { name: 'Sam Lee', line1: '12 Sample Street', line2: '', city: 'Portland', region: 'OR', postal: '97201', country: 'US', phone: '' } },
  lists: [L('l1', 'Holidays', 'holiday', 'public', true), L('l2', 'Birthday', 'birthday', 'public'), L('l3', 'Wedding', 'wedding', 'public'), L('l4', 'Baby shower', 'baby', 'private')],
  items: [
    I('i1', 'l1', 'LEGO', 'Botanical Bouquet', 60, 'purchased', 1, 0), I('i2', 'l1', 'Patagonia', 'Daypack', 99, 'purchased', 2, 5),
    I('i3', 'l1', 'West Elm', 'Ceramic Vase', 39, 'wanted', 3, 2), I('i4', 'l1', 'Williams Sonoma', 'Chef Knife', 150, 'wanted', 4, 4),
    I('i5', 'l1', "Arc'teryx", 'Merino Beanie', 55, 'declined', 5, 1),
    I('i6', 'l2', 'Nike', 'Court Sneaker', 110, 'wanted', 6, 4), I('i7', 'l2', 'Pottery Barn', 'Linen Throw', 89, 'wanted', 7, 1),
    I('i8', 'l3', 'Crate & Barrel', 'Dinner Plates', 120, 'wanted', 8, 0), I('i9', 'l3', 'Le Creuset', 'Dutch Oven', 380, 'wanted', 9, 2), I('i10', 'l3', 'Brooklinen', 'Sheet Set', 169, 'wanted', 10, 1),
    I('i11', 'l4', 'Skip Hop', 'Activity Gym', 70, 'wanted', 11, 3),
  ],
  brands: ['arcteryx', 'patagonia', 'potterybarn', 'westelm', 'lego', 'williamssonoma'], inbox: [],
};
const shared = { code: 'ABC234', listName: 'Holidays', ownerName: 'Sam', ownerHandle: 'sam.lee', ships: state.profile.address,
  items: ['i2', 'i1', 'i3', 'i4'].map((id) => state.items.find((i) => i.id === id)).map(({ id, title, brand, url, imageUrl, price, currency, note }) => ({ id, title, brand, url, imageUrl, price, currency, note })) };

// ---- a fake shop reached through the real preview proxy, for the add-by-link screen ----
const shop = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<head><meta property="og:title" content="Merino Crew Sweater"><meta property="og:image" content="${img(3)}"><meta property="product:price:amount" content="128.00"><meta property="product:price:currency" content="USD"><meta property="og:site_name" content="J.Crew"></head>`); }).listen(0, '127.0.0.1');
await new Promise((r) => shop.once('listening', r));
const proxy = createProxy({ resolve: async (h) => { if (h.endsWith('fakeshop.com')) return ['93.184.216.34']; throw new Error('NXDOMAIN'); },
  fetch: (u, init) => fetch(u.replace(/^https:\/\/shop\.fakeshop\.com/, `http://127.0.0.1:${shop.address().port}`), init) });
await new Promise((r) => proxy.listen(8787, '127.0.0.1', r));

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3 });
await ctx.addInitScript((s) => { if (!localStorage.getItem('seeded')) { localStorage.setItem('wishlist-v2', JSON.stringify({ state: s, version: 0 })); localStorage.setItem('seeded', '1'); } }, state);
await ctx.route('https://cdn.fakeshop.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svgFor(+r.request().url().match(/(\d+)\.svg/)[1]) }));
const pg = await ctx.newPage(); const errs = [];
pg.on('pageerror', (e) => errs.push(e.message));
const raw = (n) => `${TMP}/raw-${n}.png`;
const shots = [
  { name: '1-lists', headline: 'Lists for every occasion' },
  { name: '2-list', headline: 'See what’s been bought' },
  { name: '3-add-by-link', headline: 'Paste a link. We find the rest' },
  { name: '4-shared', headline: 'One link for whoever’s buying' },
  { name: '5-brands', headline: 'Follow the brands you love' },
];
const snap = async (name) => { await pg.waitForTimeout(700); await pg.screenshot({ path: raw(name) }); };
if (!process.env.FRAME_ONLY) try {
  await pg.goto(APP + '/lists', { timeout: 180000 }); await pg.getByText('Baby shower').waitFor({ timeout: 90000 });
  await snap('1-lists');
  await pg.getByText('Holidays', { exact: true }).first().click(); await pg.getByText('Merino Beanie').waitFor();
  await snap('2-list');
  await pg.goto(APP + '/add-item'); await pg.getByPlaceholder('Paste a link from any store').fill('shop.fakeshop.com/p/merino-crew');
  await pg.getByText('Fetch', { exact: true }).click(); await pg.getByText('Photo found').waitFor({ timeout: 30000 });
  await pg.getByPlaceholder('Paste a link from any store').fill('https://shop.example.com/merino-crew-sweater');   // tidy what the screenshot shows; the details are already filled in
  await snap('3-add-by-link');
  await pg.goto(APP + '/s?d=' + encodeURIComponent(JSON.stringify(shared))); await pg.getByText('Chef Knife').waitFor();
  await snap('4-shared');
  await pg.goto(APP + '/brands'); await pg.getByText('Patagonia').first().waitFor();
  await snap('5-brands');
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await pg.screenshot({ path: TMP + '/fail.png' }); process.exit(1); }
console.log('page errors:', errs.length ? errs : 'none');

// ---- frame each raw shot with a headline ----
const frame = (file, headline, H) => `<!doctype html><meta charset=utf-8><style>
*{box-sizing:border-box}html,body{margin:0}body{width:1320px;height:${H}px;overflow:hidden;background:linear-gradient(#f4f5f6,#e6e9eb);font-family:-apple-system,"Inter","Helvetica Neue",Arial,sans-serif;position:relative}
h1{position:absolute;left:90px;right:90px;top:${H > 2700 ? 150 : 110}px;margin:0;font-size:112px;line-height:1.05;letter-spacing:-3px;color:#0a0a0a;font-weight:700;text-align:center}
.phone{position:absolute;left:130px;width:1060px;top:${H > 2700 ? 560 : 470}px;border:24px solid #0a0a0a;border-radius:150px;background:#fff;overflow:hidden;box-shadow:0 60px 120px rgba(0,0,0,.2);height:${H}px}
.phone img{display:block;width:100%;margin-top:112px}
.time{position:absolute;left:92px;top:30px;font-size:44px;font-weight:600;color:#0a0a0a;letter-spacing:-1px;z-index:2}
.batt{position:absolute;right:84px;top:42px;width:76px;height:36px;border:4px solid #0a0a0a;border-radius:12px;z-index:2}.batt:before{content:"";position:absolute;inset:4px 14px 4px 4px;background:#0a0a0a;border-radius:6px}
.phone:after{content:"";position:absolute;left:50%;top:26px;width:230px;height:64px;margin-left:-115px;background:#0a0a0a;border-radius:40px}
</style><h1>${headline}</h1><div class=phone><span class=time>9:41</span><i class=batt></i><img src="file://${file}"></div>`;
const out = async (W, H, scale, dir) => {
  const p = await b.newPage({ viewport: { width: 1320, height: H }, deviceScaleFactor: scale });
  for (const s of shots) { // (written to a file and opened from there so the local image is allowed to load)
  const html = `${TMP}/frame-${s.name}.html`; writeFileSync(html, frame(raw(s.name), s.headline, H)); await p.goto('file://' + html); await p.waitForTimeout(400); await p.screenshot({ path: `${root}store/${dir}/${s.name}.png`, clip: { x: 0, y: 0, width: 1320, height: H } }); console.log('wrote', dir, s.name); }
  await p.close();
};
await out(1320, 2868, 1, 'ios');
await out(1080, 2640, 1080 / 1320, 'android');   // 1320x2640 css px at 0.818x = 1080x2160

// ---- Play feature graphic 1024x500 ----
const fg = await b.newPage({ viewport: { width: 1024, height: 500 } });
await fg.setContent(`<style>body{margin:0;width:1024px;height:500px;background:#0a0a0a;color:#fff;font-family:-apple-system,Inter,Arial,sans-serif;display:flex;align-items:center;justify-content:center;gap:48px}h1{margin:0;font-size:88px;letter-spacing:-3px}p{margin:10px 0 0;font-size:34px;color:#bdbdbd}</style>
<svg width="200" height="200" viewBox="0 0 1024 1024"><path d="M512 790 C 310 650 226 545 226 428 C 226 338 294 276 374 276 C 436 276 489 308 512 358 C 535 308 588 276 650 276 C 730 276 798 338 798 428 C 798 545 714 650 512 790 Z" fill="none" stroke="#fff" stroke-width="44" stroke-linejoin="round"/></svg>
<div><h1>WishList</h1><p>Lists anyone can buy from</p></div>`);
await fg.screenshot({ path: root + 'store/feature-graphic.png' });
await b.close(); proxy.close(); shop.close(); process.exit(0);

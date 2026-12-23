import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIp, isBlockedHostname, parseIPv6 } from './ssrf.ts';
import { assertPublicUrl, safeFetchHtml, PreviewError } from './safeFetch.ts';

test('private and reserved IPv4 are blocked, public are not', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '255.255.255.255', '198.18.0.1'])
    assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['8.8.8.8', '172.15.0.1', '172.32.0.1', '93.184.216.34', '1.1.1.1']) assert.ok(!isPrivateIp(ip), ip);
});
test('IPv6: loopback, ULA, link-local, mapped/NAT64/6to4 of private v4 are blocked', () => {
  for (const ip of ['::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::', '[::1]', '2001:db8::1'])
    assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8']) assert.ok(!isPrivateIp(ip), ip);
  assert.equal(parseIPv6('1:2:3'), null);
  assert.equal(parseIPv6('1::2::3'), null);
});
test('hostnames: internal conventions blocked', () => {
  for (const h of ['localhost', 'foo.localhost', 'printer.local', 'db.internal', 'intranet', 'metadata', 'x.corp', '', '127.0.0.1', '[::1]'])
    assert.ok(isBlockedHostname(h), h);
  for (const h of ['arcteryx.com', 'www.potterybarn.com', 'shop.example.co.uk']) assert.ok(!isBlockedHostname(h), h);
});

const resolveTo = (map: Record<string, string[]>) => async (h: string) => { if (!map[h]) throw new Error('NXDOMAIN'); return map[h]; };
const rejects = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: any) => e instanceof PreviewError && e.code === code, code);

test('assertPublicUrl: schemes, credentials, ports, numeric hosts, DNS answers', async () => {
  const r = resolveTo({ 'good.com': ['93.184.216.34'], 'evil.com': ['93.184.216.34', '10.0.0.5'], 'v6.com': ['2606:4700::1'], 'rebind.com': ['127.0.0.1'] });
  await assertPublicUrl('https://good.com/p', { resolve: r });
  await assertPublicUrl('https://v6.com/p', { resolve: r });
  await rejects(assertPublicUrl('ftp://good.com', { resolve: r }), 'invalid_url');
  await rejects(assertPublicUrl('file:///etc/passwd', { resolve: r }), 'invalid_url');
  await rejects(assertPublicUrl('javascript:alert(1)', { resolve: r }), 'invalid_url');
  await rejects(assertPublicUrl('not a url', { resolve: r }), 'invalid_url');
  await rejects(assertPublicUrl('https://user:pw@good.com', { resolve: r }), 'blocked');
  await rejects(assertPublicUrl('https://good.com:8080/', { resolve: r }), 'blocked');
  assert.equal((await assertPublicUrl('https://good.com:443/', { resolve: r })).hostname, 'good.com');  // explicit default port is fine
  await rejects(assertPublicUrl('http://localhost/', { resolve: r }), 'blocked');
  await rejects(assertPublicUrl('http://127.0.0.1/', { resolve: r }), 'blocked');
  await rejects(assertPublicUrl('http://2130706433/', { resolve: r }), 'blocked');            // decimal form of 127.0.0.1
  await rejects(assertPublicUrl('http://0x7f.0.0.1/', { resolve: r }), 'blocked');
  await rejects(assertPublicUrl('http://[::1]/', { resolve: r }), 'blocked');
  await rejects(assertPublicUrl('http://169.254.169.254/latest/meta-data', { resolve: r }), 'blocked');
  await rejects(assertPublicUrl('https://evil.com/', { resolve: r }), 'blocked');             // one private answer is enough
  await rejects(assertPublicUrl('https://rebind.com/', { resolve: r }), 'blocked');
  await rejects(assertPublicUrl('https://nx.com/', { resolve: r }), 'network');
});

const html = (body: string, headers: Record<string, string> = {}) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

test('safeFetchHtml: follows redirects but re-validates every hop', async () => {
  const resolve = resolveTo({ 'a.com': ['93.184.216.34'], 'b.com': ['93.184.216.35'], 'sneaky.com': ['93.184.216.36'] });
  const pages: Record<string, () => Response> = {
    'https://a.com/start': () => redirect('https://b.com/final'),
    'https://b.com/final': () => html('<title>ok</title>'),
    'https://sneaky.com/x': () => redirect('http://169.254.169.254/latest/meta-data'),
    'https://a.com/loop': () => redirect('https://a.com/loop'),
    'https://a.com/rel': () => redirect('/final2'),
    'https://a.com/final2': () => html('rel ok'),
  };
  const calls: string[] = [];
  const deps = { resolve, fetch: async (u: string) => { calls.push(u); const p = pages[u]; if (!p) throw new Error('no such page ' + u); return p(); } };
  assert.deepEqual(await safeFetchHtml('https://a.com/start', deps), { url: 'https://b.com/final', html: '<title>ok</title>' });
  assert.equal((await safeFetchHtml('https://a.com/rel', deps)).html, 'rel ok');
  await rejects(safeFetchHtml('https://sneaky.com/x', deps), 'blocked');
  assert.ok(!calls.includes('http://169.254.169.254/latest/meta-data'));                       // never even requested
  await rejects(safeFetchHtml('https://a.com/loop', deps), 'too_many_redirects');
});

test('safeFetchHtml: content type, status, size and timeout', async () => {
  const resolve = resolveTo({ 'a.com': ['93.184.216.34'] });
  const mk = (res: () => Response | Promise<Response>) => ({ resolve, fetch: async () => res() });
  await rejects(safeFetchHtml('https://a.com/', mk(() => new Response('x', { headers: { 'content-type': 'application/pdf' } }))), 'not_html');
  await rejects(safeFetchHtml('https://a.com/', mk(() => new Response('', { status: 403 }))), 'http_error');
  const big = 'a'.repeat(300_000);
  const r = await safeFetchHtml('https://a.com/', mk(() => html(big)), { maxBytes: 1000 });
  assert.equal(r.html.length, 1000);                                                          // truncated, not rejected
  await rejects(safeFetchHtml('https://a.com/', { resolve, fetch: (_u: string, init: any) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) }, { timeoutMs: 30 }), 'timeout');
  await rejects(safeFetchHtml('https://a.com/', { resolve, fetch: async () => { throw new TypeError('fetch failed'); } }), 'network');
});

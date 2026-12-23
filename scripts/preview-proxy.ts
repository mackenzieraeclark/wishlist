// Local helper for the BROWSER preview only. Browsers block pages from reading other sites, so this tiny server
// fetches product pages for the preview app. It uses the same SSRF protections as the production edge function.
// Phones do not need it. Run with `npm run web` (starts it for you) or `npm run preview-proxy`.
import http from 'node:http';
import dns from 'node:dns/promises';
import { pathToFileURL } from 'node:url';
import { parseProductHtml, hostBrand } from '../supabase/functions/_shared/linkPreview.ts';
import { PreviewError, safeFetchHtml, type Deps } from '../supabase/functions/_shared/safeFetch.ts';

const ALLOWED_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;   // only the local preview may read responses

export const nodeDeps: Deps = {
  fetch: (u, init) => fetch(u, init),
  resolve: async (host) => (await dns.lookup(host, { all: true })).map((a) => a.address),
};

export function createProxy(deps: Deps = nodeDeps) {
  return http.createServer(async (req, res) => {
    const origin = String(req.headers.origin ?? '');
    const cors: Record<string, string> = ALLOWED_ORIGIN.test(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    const send = (status: number, body: unknown) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': '*' }); return res.end(); }
    const u = new URL(req.url ?? '/', 'http://localhost');
    if (req.method !== 'GET' || u.pathname !== '/preview') return send(404, { error: 'not_found' });
    if (origin && !cors['Access-Control-Allow-Origin']) return send(403, { error: 'forbidden_origin' });   // a random website cannot use your proxy
    const target = u.searchParams.get('url') ?? '';
    if (target.length > 2048) return send(400, { error: 'invalid_url' });
    try {
      const { url, html } = await safeFetchHtml(target, deps);
      const p = parseProductHtml(html, url);
      send(200, { url, ...p, brand: p.brand ?? hostBrand(url) });
    } catch (e) {
      if (e instanceof PreviewError) return send(e.code === 'blocked' || e.code === 'invalid_url' ? 400 : 502, { error: e.code });
      send(502, { error: 'network' });
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PREVIEW_PROXY_PORT ?? 8787);
  createProxy().listen(port, '127.0.0.1', () => console.log(`link preview proxy on http://127.0.0.1:${port}`));
}

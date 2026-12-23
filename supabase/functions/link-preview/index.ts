// Supabase Edge Function (Deno). Fetches a product page for a signed-in user and returns title, image and price.
// Used when the phone cannot read a page itself (many shops block apps) and by the browser, which is blocked by CORS.
// Deploy: supabase functions deploy link-preview        (JWT verification stays ON)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseProductHtml, hostBrand } from '../_shared/linkPreview.ts';
import { PreviewError, safeFetchHtml } from '../_shared/safeFetch.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',  // safe: every call needs the caller's own bearer token, and no cookies are used
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const url = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function resolve(host: string): Promise<string[]> {
  const out: string[] = [];
  for (const type of ['A', 'AAAA'] as const) {
    try { out.push(...(await Deno.resolveDns(host, type))); } catch { /* no records of this type */ }
  }
  if (!out.length) throw new Error('NXDOMAIN');
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // The anon key is also a valid JWT, so verify there is an actual user behind it.
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !u.user) return json({ error: 'unauthorized' }, 401);

  let target: unknown;
  try { target = (await req.json())?.url; } catch { return json({ error: 'invalid_url' }, 400); }
  if (typeof target !== 'string' || target.length > 2048) return json({ error: 'invalid_url' }, 400);

  const { data: allowed } = await admin.rpc('consume_preview_quota', { p_user: u.user.id, p_limit: 60 });
  if (allowed !== true) return json({ error: 'rate_limited' }, 429);

  try {
    const { url: finalUrl, html } = await safeFetchHtml(target, { fetch: (x, init) => fetch(x, init), resolve });
    const p = parseProductHtml(html, finalUrl);
    return json({ url: finalUrl, ...p, brand: p.brand ?? hostBrand(finalUrl) });
  } catch (e) {
    if (e instanceof PreviewError) return json({ error: e.code }, e.code === 'blocked' || e.code === 'invalid_url' ? 400 : 502);
    console.error('link-preview failed', String(e));
    return json({ error: 'network' }, 502);
  }
});

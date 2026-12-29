// Called by the app right after Sign in with Apple. Swaps Apple's one-time authorization code (valid ~5 minutes)
// for a refresh token and stores it server-side, so delete-account can revoke it later.
// Deploy: supabase functions deploy apple-link      Secrets: see docs/apple-signin.md
import { createClient } from 'npm:@supabase/supabase-js@2';
import { credsFromEnv, exchangeAuthCode } from '../_shared/apple.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u, error } = await admin.auth.getUser(token);               // the anon key is also a JWT: require a real user
  if (error || !u.user) return json({ error: 'unauthorized' }, 401);
  // Only accounts that actually signed in with Apple can attach an Apple token.
  if (!u.user.identities?.some((i) => i.provider === 'apple')) return json({ error: 'not_an_apple_account' }, 400);

  const creds = credsFromEnv((k) => Deno.env.get(k));
  if (!creds) return json({ error: 'not_configured' }, 501);

  let code: unknown;
  try { code = (await req.json())?.authorizationCode; } catch { return json({ error: 'bad_request' }, 400); }
  if (typeof code !== 'string' || code.length < 10 || code.length > 2048) return json({ error: 'bad_request' }, 400);

  try {
    const refresh = await exchangeAuthCode(code, creds, (url, init) => fetch(url, init));
    const { error: dbErr } = await admin.from('apple_tokens').upsert({ user_id: u.user.id, refresh_token: refresh });
    if (dbErr) throw dbErr;
    return json({ ok: true });
  } catch (e) {
    console.error('apple-link failed', String(e));                          // never log the code or token
    return json({ error: 'apple_failed' }, 502);
  }
});

// Deletes the signed-in user's account. For Sign in with Apple accounts it first revokes the Apple token
// (App Store guideline 5.1.1(v)). A failure to reach Apple never blocks the deletion; it is logged and reported.
// Deploy: supabase functions deploy delete-account      Secrets: see docs/apple-signin.md
import { createClient } from 'npm:@supabase/supabase-js@2';
import { credsFromEnv, revokeRefreshToken } from '../_shared/apple.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u, error } = await admin.auth.getUser(token);
  if (error || !u.user) return json({ error: 'unauthorized' }, 401);
  const id = u.user.id;

  // null = nothing to revoke (not an Apple account, or signed in before this existed); false = tried and failed
  let appleRevoked: boolean | null = null;
  const { data: row } = await admin.from('apple_tokens').select('refresh_token').eq('user_id', id).maybeSingle();
  if (row?.refresh_token) {
    const creds = credsFromEnv((k) => Deno.env.get(k));
    if (!creds) { appleRevoked = false; console.error('delete-account: Apple secrets are not set, token not revoked'); }
    else {
      try { await revokeRefreshToken(row.refresh_token, creds, (url, init) => fetch(url, init)); appleRevoked = true; }
      catch (e) { appleRevoked = false; console.error('delete-account: Apple revoke failed', String(e)); }
    }
  }

  const { error: delErr } = await admin.auth.admin.deleteUser(id);          // cascades through every table (see 0001, 0004, 0005, 0008)
  if (delErr) { console.error('delete-account: delete failed', String(delErr)); return json({ error: 'delete_failed' }, 500); }
  return json({ deleted: true, appleRevoked });
});

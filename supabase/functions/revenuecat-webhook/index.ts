// Supabase Edge Function (Deno). Receives RevenueCat webhooks and sets profiles.is_plus.
// Deploy: supabase functions deploy revenuecat-webhook --no-verify-jwt
// Secrets: supabase secrets set REVENUECAT_WEBHOOK_SECRET=<long random string>
//          (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { decide, safeEqual } from './logic.ts';

const secret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET') ?? '';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  // RevenueCat sends whatever you put in the webhook's "Authorization header" field verbatim.
  const auth = req.headers.get('authorization') ?? '';
  if (!secret || !safeEqual(auth.replace(/^Bearer\s+/i, ''), secret)) return new Response('unauthorized', { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return new Response('bad json', { status: 400 }); }

  const d = decide(body, Date.now());
  if (d.action === 'ignore') return Response.json({ ok: true, ignored: d.reason });

  const { data, error } = await db.rpc('apply_entitlement', { p_user: d.userId, p_active: d.active, p_event_ms: d.eventMs });
  // A non-2xx makes RevenueCat retry, which is what we want for transient database errors.
  if (error) { console.error('apply_entitlement failed', error.message); return new Response('error', { status: 500 }); }
  return Response.json({ ok: true, applied: data === true, active: d.active });
});

// Supabase Edge Function (Deno). Delivers queued rows from `notifications` through Expo's push service.
// Triggered by a Database Webhook on INSERT into public.notifications (see docs/push.md). It ignores the payload
// and drains the outbox, so a missed webhook is picked up by the next one (or by a cron call).
// Deploy:  supabase functions deploy send-push --no-verify-jwt
// Secrets: supabase secrets set PUSH_WEBHOOK_SECRET=<long random>   (optional: EXPO_ACCESS_TOKEN)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildMessages, chunk, deadTokens, failedCount, type Notif } from './logic.ts';

const secret = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';
const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const auth = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!secret || !same(auth, secret)) return new Response('unauthorized', { status: 401 });

  const { data: claimed, error } = await db.rpc('claim_notifications', { p_limit: 50 });
  if (error) { console.error('claim failed', error.message); return new Response('error', { status: 500 }); }
  const notifs = (claimed ?? []) as Notif[];
  if (!notifs.length) return Response.json({ ok: true, sent: 0 });

  const { data: rows, error: tErr } = await db.from('push_tokens').select('token,user_id').in('user_id', [...new Set(notifs.map((n) => n.user_id))]);
  if (tErr) { await release(notifs); return new Response('error', { status: 500 }); }
  const byUser: Record<string, string[]> = {};
  for (const r of rows ?? []) (byUser[r.user_id] ??= []).push(r.token);

  const msgs = buildMessages(notifs, byUser);
  let failed = 0;
  const dead: string[] = [];
  try {
    for (const part of chunk(msgs)) {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(expoToken ? { Authorization: `Bearer ${expoToken}` } : {}) },
        body: JSON.stringify(part),
      });
      if (!res.ok) throw new Error(`expo ${res.status}`);
      const { data: tickets } = await res.json();
      dead.push(...deadTokens(part, tickets ?? []));
      failed += failedCount(tickets ?? []);
    }
  } catch (e) {
    // Expo unreachable: put the batch back so the next run retries it.
    console.error('expo send failed', String(e));
    await release(notifs);
    return new Response('error', { status: 502 });
  }
  if (dead.length) await db.from('push_tokens').delete().in('token', dead);
  return Response.json({ ok: true, sent: msgs.length, removedTokens: dead.length, failed });
});

async function release(notifs: Notif[]) {
  await db.from('notifications').update({ sent_at: null }).in('id', notifs.map((n) => n.id));
}

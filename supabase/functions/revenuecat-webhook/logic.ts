// Pure decision logic for RevenueCat webhooks (no Deno/Node APIs, so it is unit-tested in node).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ENTITLEMENT = 'plus';

export type Decision =
  | { action: 'ignore'; reason: string }
  | { action: 'apply'; userId: string; active: boolean; eventMs: number };

export function decide(body: any, nowMs: number): Decision {
  const e = body?.event;
  if (!e || typeof e.type !== 'string') return { action: 'ignore', reason: 'no event' };
  if (e.type === 'TEST') return { action: 'ignore', reason: 'test event' };
  if (e.type === 'TRANSFER') return { action: 'ignore', reason: 'transfer: handled by the follow-up events' };

  // Only the plus entitlement matters. If RevenueCat lists entitlements and plus is not one, skip.
  if (Array.isArray(e.entitlement_ids) && !e.entitlement_ids.includes(ENTITLEMENT)) return { action: 'ignore', reason: 'other entitlement' };

  // Purchases are tied to the Supabase user id via Purchases.logIn(userId). Anonymous RC ids are not ours.
  const candidates: unknown[] = [e.app_user_id, ...(Array.isArray(e.aliases) ? e.aliases : [])];
  const userId = candidates.find((x): x is string => typeof x === 'string' && UUID.test(x));
  if (!userId) return { action: 'ignore', reason: 'no supabase user id' };

  const eventMs = Number(e.event_timestamp_ms);
  if (!Number.isFinite(eventMs) || eventMs <= 0) return { action: 'ignore', reason: 'no event time' };

  // Active until the paid period ends. CANCELLATION and BILLING_ISSUE therefore stay active until then,
  // and EXPIRATION is explicit. A missing expiry means non-expiring (lifetime) unless it is an EXPIRATION.
  const exp = e.expiration_at_ms == null ? null : Number(e.expiration_at_ms);
  const active = e.type === 'EXPIRATION' ? false : exp === null ? true : exp > nowMs;
  return { action: 'apply', userId, active, eventMs };
}

/** Constant-time string compare for the shared secret. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

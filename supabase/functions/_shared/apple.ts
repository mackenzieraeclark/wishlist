// Sign in with Apple server calls: exchange the one-time authorization code for a refresh token (at sign-in),
// and revoke that token (when the account is deleted, as App Store guideline 5.1.1(v) requires).
// Pure: takes `fetch` so it can be tested without Apple. Uses only WebCrypto, so it runs in Deno and Node.

export interface AppleCreds { teamId: string; keyId: string; clientId: string; privateKey: string }

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b);
  let s = ''; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Accepts the .p8 contents with real or escaped ("\n") newlines, or just the base64 body. */
export function pemToDer(pem: string): Uint8Array {
  const body = pem.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) [A-Z ]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(body);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** The "client secret" Apple wants is a short-lived ES256 JWT signed with your .p8 key. */
export async function appleClientSecret(c: AppleCreds, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(c.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: c.keyId, typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: c.teamId, iat: nowSec, exp: nowSec + 600, aud: 'https://appleid.apple.com', sub: c.clientId }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${claims}`)); // raw r||s, which is what JWT wants
  return `${head}.${claims}.${b64url(sig)}`;
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text(): Promise<string> }>;
const post = (f: Fetch, url: string, params: Record<string, string>) =>
  f(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });

export class AppleError extends Error { status: number; constructor(msg: string, status: number) { super(msg); this.status = status; } }

export async function exchangeAuthCode(code: string, c: AppleCreds, f: Fetch, nowSec?: number): Promise<string> {
  const r = await post(f, 'https://appleid.apple.com/auth/token', {
    client_id: c.clientId, client_secret: await appleClientSecret(c, nowSec), code, grant_type: 'authorization_code' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || typeof j?.refresh_token !== 'string') throw new AppleError(`apple token exchange failed: ${j?.error ?? r.status}`, r.status);
  return j.refresh_token;
}

export async function revokeRefreshToken(token: string, c: AppleCreds, f: Fetch, nowSec?: number): Promise<void> {
  const r = await post(f, 'https://appleid.apple.com/auth/revoke', {
    client_id: c.clientId, client_secret: await appleClientSecret(c, nowSec), token, token_type_hint: 'refresh_token' });
  if (!r.ok) throw new AppleError(`apple revoke failed: ${r.status}`, r.status);
}

/** Reads APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_CLIENT_ID (the app's bundle id), APPLE_PRIVATE_KEY. Null if any is missing. */
export function credsFromEnv(get: (k: string) => string | undefined): AppleCreds | null {
  const teamId = get('APPLE_TEAM_ID'), keyId = get('APPLE_KEY_ID'), clientId = get('APPLE_CLIENT_ID'), privateKey = get('APPLE_PRIVATE_KEY');
  return teamId && keyId && clientId && privateKey ? { teamId, keyId, clientId, privateKey } : null;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { appleClientSecret, exchangeAuthCode, revokeRefreshToken, credsFromEnv, pemToDer, AppleError } from './apple.ts';

const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
const body64 = Buffer.from(der).toString('base64');
const PEM = `-----BEGIN PRIVATE KEY-----\n${body64.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`;
const creds = { teamId: 'TEAM123456', keyId: 'KEY1234567', clientId: 'com.wishlist.app', privateKey: PEM };
const dec = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString());

test('client secret is a valid ES256 JWT with the claims Apple requires', async () => {
  const jwt = await appleClientSecret(creds, 1_800_000_000);
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(dec(h), { alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
  assert.deepEqual(dec(c), { iss: 'TEAM123456', iat: 1_800_000_000, exp: 1_800_000_600, aud: 'https://appleid.apple.com', sub: 'com.wishlist.app' });
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${c}`));
  assert.equal(ok, true);
  assert.equal(Buffer.from(s, 'base64url').length, 64);                       // raw r||s, not DER
});

test('the key can be pasted with real newlines, escaped \\n, or as bare base64', async () => {
  for (const pk of [PEM, PEM.replace(/\n/g, '\\n'), body64]) {
    assert.deepEqual(pemToDer(pk), der);
    await appleClientSecret({ ...creds, privateKey: pk });
  }
  await assert.rejects(appleClientSecret({ ...creds, privateKey: 'not a key' }));
});

const fake = (status: number, json: any) => {
  const calls: { url: string; body: URLSearchParams; headers: any }[] = [];
  const f = async (url: string, init: any) => { calls.push({ url, body: new URLSearchParams(init.body), headers: init.headers }); return { ok: status < 300, status, json: async () => json, text: async () => JSON.stringify(json) }; };
  return { f, calls };
};

test('exchange sends the one-time code and returns the refresh token', async () => {
  const { f, calls } = fake(200, { refresh_token: 'r1', access_token: 'a' });
  assert.equal(await exchangeAuthCode('code-xyz', creds, f), 'r1');
  assert.equal(calls[0].url, 'https://appleid.apple.com/auth/token');
  assert.equal(calls[0].headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.deepEqual([calls[0].body.get('grant_type'), calls[0].body.get('code'), calls[0].body.get('client_id')], ['authorization_code', 'code-xyz', 'com.wishlist.app']);
  assert.equal(calls[0].body.get('client_secret')!.split('.').length, 3);
});
test('exchange fails loudly on an Apple error or a missing token', async () => {
  await assert.rejects(exchangeAuthCode('bad', creds, fake(400, { error: 'invalid_grant' }).f), (e: any) => e instanceof AppleError && /invalid_grant/.test(e.message) && e.status === 400);
  await assert.rejects(exchangeAuthCode('x', creds, fake(200, {}).f), /exchange failed/);
});

test('revoke sends the refresh token with the right hint', async () => {
  const { f, calls } = fake(200, {});
  await revokeRefreshToken('r1', creds, f);
  assert.equal(calls[0].url, 'https://appleid.apple.com/auth/revoke');
  assert.deepEqual([calls[0].body.get('token'), calls[0].body.get('token_type_hint')], ['r1', 'refresh_token']);
  await assert.rejects(revokeRefreshToken('r1', creds, fake(500, {}).f), /revoke failed: 500/);
});

test('credsFromEnv needs all four settings', () => {
  const env: Record<string, string> = { APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K', APPLE_CLIENT_ID: 'c', APPLE_PRIVATE_KEY: 'p' };
  assert.deepEqual(credsFromEnv((k) => env[k]), { teamId: 'T', keyId: 'K', clientId: 'c', privateKey: 'p' });
  delete env.APPLE_KEY_ID;
  assert.equal(credsFromEnv((k) => env[k]), null);
});

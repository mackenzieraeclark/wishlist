import React, { useState } from 'react';
import { router } from 'expo-router';
import { Button, Field, Screen, Small, Title } from '../src/components/ui';
import { sendCode, verifyCode } from '../src/api/session';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await f(); } catch (e: any) { setErr(e?.message ?? 'Something went wrong.'); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <Title>{sent ? 'Check your email' : 'Sign in'}</Title>
      <Small style={{ marginBottom: 16 }}>{sent ? `We sent a code to ${email.trim()}.` : 'Back up your lists and send them to anyone. No password.'}</Small>
      {!sent ? (
        <>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" autoFocus />
          <Button label="Send code" loading={busy} disabled={!/.+@.+\..+/.test(email)} onPress={() => run(async () => { await sendCode(email); setSent(true); })} />
        </>
      ) : (
        <>
          <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" autoFocus textContentType="oneTimeCode" />
          <Button label="Verify" loading={busy} disabled={code.trim().length < 6} onPress={() => run(async () => { await verifyCode(email, code); router.back(); })} />
          <Button variant="ghost" label="Use a different email" onPress={() => { setSent(false); setCode(''); }} />
        </>
      )}
      {err ? <Small style={{ marginTop: 12 }}>{err}</Small> : null}
    </Screen>
  );
}

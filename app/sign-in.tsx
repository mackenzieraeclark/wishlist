import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import * as AppleAuth from 'expo-apple-authentication';
import { router } from 'expo-router';
import { Button, Field, Screen, Small, Title } from '../src/components/ui';
import { appleAvailable, sendCode, signInWithApple, signInWithGoogle, signInWithPassword, verifyCode } from '../src/api/session';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [usePw, setUsePw] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [apple, setApple] = useState(false);
  useEffect(() => { appleAvailable().then(setApple); }, []);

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
          {apple && (
            <View style={{ marginBottom: 10 }}>
              <AppleAuth.AppleAuthenticationButton
                buttonType={AppleAuth.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={AppleAuth.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={25}
                style={{ height: 50 }}
                onPress={() => run(async () => { if (await signInWithApple()) router.back(); })}
              />
            </View>
          )}
          <Button variant="outline" label="Continue with Google" disabled={busy} onPress={() => run(async () => { if (await signInWithGoogle()) router.back(); })} style={{ marginBottom: 20 }} />
          <Small style={{ textAlign: 'center', marginBottom: 12 }}>or use email</Small>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" autoFocus />
          {usePw && <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="current-password" />}
          {usePw ? (
            <Button label="Sign in" loading={busy} disabled={!/.+@.+\..+/.test(email) || !pw} onPress={() => run(async () => { await signInWithPassword(email, pw); router.back(); })} />
          ) : (
            <Button label="Send code" loading={busy} disabled={!/.+@.+\..+/.test(email)} onPress={() => run(async () => { await sendCode(email); setSent(true); })} />
          )}
          <Button variant="ghost" label={usePw ? 'Email me a code instead' : 'I have a password'} onPress={() => { setUsePw(!usePw); setPw(''); setErr(null); }} />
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

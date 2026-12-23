import React, { useEffect, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { router } from 'expo-router';
import type { PurchasesPackage } from 'react-native-purchases';
import { Button, Screen, Small, Title } from '../src/components/ui';
import { FREE_LIST_LIMIT, useStore } from '../src/store';
import { space, type } from '../src/theme';
import { cloudEnabled } from '../src/api/supabase';
import { useSession } from '../src/api/session';
import { buy, loadPackages, purchasesEnabled, restore, waitForPlus } from '../src/api/purchases';

const PERKS = ['Unlimited active lists', 'Private lists, shared with a code', 'Everything in Free'];
const TERMS = process.env.EXPO_PUBLIC_TERMS_URL || 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const PRIVACY = process.env.EXPO_PUBLIC_PRIVACY_URL || '';

const periodLabel = (p: PurchasesPackage) =>
  ({ MONTHLY: 'month', ANNUAL: 'year', WEEKLY: 'week', TWO_MONTH: '2 months', THREE_MONTH: '3 months', SIX_MONTH: '6 months', LIFETIME: '' } as Record<string, string>)[p.packageType] ?? '';

export default function Paywall() {
  const premium = useStore((s) => s.profile.isPremium);
  const setPremium = useStore((s) => s.setPremium);
  const signedIn = !!useSession((s) => s.session);
  const [packages, setPackages] = useState<PurchasesPackage[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const live = cloudEnabled && purchasesEnabled;

  useEffect(() => {
    if (live && signedIn && !premium) loadPackages().then(setPackages).catch(() => setLoadErr(true));
  }, [live, signedIn, premium]);

  const activate = async () => {
    setBusy('wait');
    const ok = await waitForPlus();
    setBusy(null);
    if (ok) router.back();
    else Alert.alert('Almost there', 'Your purchase went through but is still being confirmed. Plus will turn on shortly. You can also tap Restore purchases.');
  };

  const purchase = async (pkg: PurchasesPackage) => {
    setBusy(pkg.identifier);
    try {
      if ((await buy(pkg)) === 'purchased') await activate();
    } catch (e: any) {
      Alert.alert('Purchase failed', e?.message ?? 'Please try again.');
    } finally {
      setBusy((b) => (b === 'wait' ? b : null));
    }
  };

  const doRestore = async () => {
    setBusy('restore');
    try {
      await restore();
      if (await waitForPlus(8000)) router.back();
      else Alert.alert('Nothing to restore', 'We could not find an active Plus subscription for this account.');
    } catch (e: any) {
      Alert.alert('Could not restore', e?.message ?? 'Please try again.');
    } finally { setBusy(null); }
  };

  const manage = () => Linking.openURL(Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions');

  let body: React.ReactNode;
  if (premium) {
    body = (
      <>
        <Small>You have Plus. Thank you.</Small>
        {live && <Button variant="outline" label="Manage subscription" onPress={manage} style={{ marginTop: space.md }} />}
        {!live && __DEV__ && <Button variant="ghost" label="Switch back to Free (dev)" onPress={() => { setPremium(false); router.back(); }} />}
      </>
    );
  } else if (live && !signedIn) {
    body = <><Small>Plus is tied to your account so it follows you to a new phone.</Small><View style={{ height: space.md }} /><Button label="Sign in to continue" onPress={() => router.replace('/sign-in')} /></>;
  } else if (live) {
    body = (
      <>
        {packages === null && !loadErr && <Small>Loading prices…</Small>}
        {loadErr && <Small>Could not load prices. Check your connection and reopen this screen.</Small>}
        {packages?.length === 0 && <Small>Plus is not available to buy right now.</Small>}
        {packages?.map((p) => (
          <View key={p.identifier} style={{ marginBottom: space.sm }}>
            <Button
              label={`${p.product.priceString}${periodLabel(p) ? ` / ${periodLabel(p)}` : ''}`}
              onPress={() => purchase(p)}
              loading={busy === p.identifier}
              disabled={!!busy}
            />
          </View>
        ))}
        <Button variant="ghost" label="Restore purchases" onPress={doRestore} loading={busy === 'restore'} disabled={!!busy && busy !== 'restore'} />
        {busy === 'wait' && <Small style={{ textAlign: 'center' }}>Confirming your purchase…</Small>}
        <Small style={{ marginTop: space.md }}>
          Payment is charged to your {Platform.OS === 'ios' ? 'Apple ID' : 'Google Play'} account at confirmation. The subscription renews automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel anytime in your account settings.
        </Small>
        <View style={{ flexDirection: 'row', gap: 16, marginTop: space.sm }}>
          <Text style={[type.small, { textDecorationLine: 'underline' }]} onPress={() => Linking.openURL(TERMS)}>Terms</Text>
          {PRIVACY ? <Text style={[type.small, { textDecorationLine: 'underline' }]} onPress={() => Linking.openURL(PRIVACY)}>Privacy</Text> : null}
        </View>
      </>
    );
  } else if (__DEV__ && !cloudEnabled) {
    body = <><Button label="Try Plus (local dev toggle)" onPress={() => { setPremium(true); router.back(); }} /><Small style={{ marginTop: 8, textAlign: 'center' }}>Development only. Real purchases need Supabase and RevenueCat keys.</Small></>;
  } else {
    body = <Small>Plus purchases are not available in this build yet.</Small>;
  }

  return (
    <Screen>
      <Title>WishList Plus</Title>
      <Small>Free includes {FREE_LIST_LIMIT} active public lists and unlimited archived items.</Small>
      <View style={{ marginVertical: space.lg, gap: 12 }}>{PERKS.map((p) => <Text key={p} style={type.body}>—  {p}</Text>)}</View>
      {body}
    </Screen>
  );
}

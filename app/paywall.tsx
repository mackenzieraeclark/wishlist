import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Screen, Small, Title } from '../src/components/ui';
import { FREE_LIST_LIMIT, useStore } from '../src/store';
import { space, type } from '../src/theme';
import { useSession } from '../src/api/session';

const PERKS = ['Unlimited active lists', 'Private lists, shared with a code', 'Everything in Free'];

export default function Paywall() {
  const premium = useStore((s) => s.profile.isPremium);
  const setPremium = useStore((s) => s.setPremium);
  const signedIn = !!useSession((s) => s.session);
  return (
    <Screen>
      <Title>WishList Plus</Title>
      <Small>Free includes {FREE_LIST_LIMIT} active public lists and unlimited archived items.</Small>
      <View style={{ marginVertical: space.lg, gap: 12 }}>{PERKS.map((p) => <Text key={p} style={type.body}>—  {p}</Text>)}</View>
      {/* TODO: replace with StoreKit / Play Billing (e.g. RevenueCat). This toggle is a development stand-in. */}
      {signedIn ? <Small>Plus is tied to your account and will be available once in-app purchases are connected.</Small> : <Button label={premium ? 'Switch back to Free (dev)' : 'Try Plus (dev toggle)'} onPress={() => { setPremium(!premium); router.back(); }} />}
      <Small style={{ marginTop: 12, textAlign: 'center' }}>Purchases are not connected yet.</Small>
    </Screen>
  );
}

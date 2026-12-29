import React, { useEffect, useState } from 'react';
import { Linking, Text, View, Pressable } from 'react-native';
import { Alert } from '../../src/lib/alert';
import { router } from 'expo-router';
import { Button, Chip, Field, Label, Screen, Small, Title } from '../../src/components/ui';
import { brandById } from '../../src/lib/catalog';
import { useStore } from '../../src/store';
import { cloudEnabled } from '../../src/api/supabase';
import { deleteAccount, signOut, useSession } from '../../src/api/session';
import { disablePush, enablePush, isPushEnabled } from '../../src/api/push';
import { HandleHint, PeopleSection } from '../../src/components/PeopleSection';
import { space, type } from '../../src/theme';

const SUPPORT = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '';
const TERMS = process.env.EXPO_PUBLIC_TERMS_URL || '';
const PRIVACY = process.env.EXPO_PUBLIC_PRIVACY_URL || '';

export default function Profile() {
  const { profile, updateProfile, brands, lists } = useStore();
  const session = useSession((x) => x.session);
  const syncError = useSession((x) => x.syncError);
  const [pushOn, setPushOn] = useState(false);
  useEffect(() => { if (session) isPushEnabled().then(setPushOn); }, [session]);
  const togglePush = async () => {
    if (pushOn) { await disablePush(); setPushOn(false); return; }
    const r = await enablePush();
    if (r === 'enabled') setPushOn(true);
    else if (r === 'denied') Alert.alert('Notifications are off', 'Turn them on for WishList in your phone\u2019s Settings, then try again.');
    else if (r === 'unsupported') Alert.alert('Not available here', 'Push notifications need a physical phone and a full build of the app.');
    else Alert.alert('Could not turn on notifications', 'Please try again.');
  };
  const a = profile.address;
  const setA = (k: keyof typeof a) => (v: string) => updateProfile({ address: { ...a, [k]: v } });
  const publicLists = lists.filter((l) => !l.archived && l.visibility === 'public');

  return (
    <Screen>
      <Title>Profile</Title>
      {cloudEnabled && (
        <View style={{ marginBottom: space.md }}>
          {session ? (
            <>
              <Small>Signed in as {session.user.email}. Your lists are backed up.</Small>
              {syncError ? <Small style={{ marginTop: 4 }}>Sync problem: {syncError}</Small> : null}
            </>
          ) : (
            <Button variant="outline" label="Sign in to back up and send lists" onPress={() => router.push('/sign-in')} />
          )}
        </View>
      )}
      <Field label="Name" value={profile.name} onChangeText={(name) => updateProfile({ name })} />
      <Field label="Handle" value={profile.handle} onChangeText={(handle) => updateProfile({ handle: handle.replace(/[^a-z0-9_.]/gi, '').toLowerCase() })} autoCapitalize="none" />
      {session && <HandleHint handle={profile.handle} />}

      <Label>Brands I like</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {brands.length === 0 ? <Small>Connect brands to show them here.</Small> : brands.map((b) => <Chip key={b} label={brandById(b)?.name ?? b} selected onPress={() => router.push(`/brand/${b}`)} />)}
      </View>

      <Label>Public lists</Label>
      {publicLists.length === 0 ? <Small>None yet.</Small> : publicLists.map((l) => <Pressable key={l.id} onPress={() => router.push(`/list/${l.id}`)}><Text style={[type.body, { paddingVertical: 6 }]}>{l.name}</Text></Pressable>)}

      {session && <PeopleSection />}

      <Label>Shipping info</Label>
      <Small style={{ marginBottom: space.md }}>Enter it once. Anyone buying from your list ships here, and never has to type it again.</Small>
      <Field label="Full name" value={a.name} onChangeText={setA('name')} textContentType="name" />
      <Field label="Address" value={a.line1} onChangeText={setA('line1')} textContentType="streetAddressLine1" />
      <Field label="Apt, suite" value={a.line2} onChangeText={setA('line2')} />
      <Field label="City" value={a.city} onChangeText={setA('city')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field label="State" value={a.region} onChangeText={setA('region')} autoCapitalize="characters" /></View>
        <View style={{ flex: 1 }}><Field label="Postal code" value={a.postal} onChangeText={setA('postal')} keyboardType="numbers-and-punctuation" /></View>
      </View>
      <Field label="Country" value={a.country} onChangeText={setA('country')} />
      <Field label="Phone" value={a.phone} onChangeText={setA('phone')} keyboardType="phone-pad" />

      <Label>Plan</Label>
      <Button variant="outline" label={profile.isPremium ? 'Plus active' : 'Upgrade to Plus'} onPress={() => router.push('/paywall')} />
      {(SUPPORT || TERMS || PRIVACY) ? (
        <>
          <Label>Help</Label>
          {SUPPORT ? <Button variant="ghost" label="Contact support" onPress={() => Linking.openURL(`mailto:${SUPPORT}?subject=WishList%20support`)} /> : null}
          {TERMS ? <Button variant="ghost" label="Terms of Use" onPress={() => Linking.openURL(TERMS)} /> : null}
          {PRIVACY ? <Button variant="ghost" label="Privacy Policy" onPress={() => Linking.openURL(PRIVACY)} /> : null}
        </>
      ) : null}
      {session && (
        <>
          <Label>Notifications</Label>
          <Button variant="outline" label={pushOn ? 'Purchase alerts: on' : 'Turn on purchase alerts'} onPress={togglePush} />
          <Label>Account</Label>
          <Button variant="ghost" label="Sign out" onPress={() => signOut()} />
          <Button variant="ghost" label="Delete account" onPress={() => Alert.alert('Delete your account?', 'Your lists, items and shipping info are permanently deleted.', [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteAccount().catch((e) => Alert.alert('Could not delete', e.message)) }])} />
        </>
      )}
    </Screen>
  );
}

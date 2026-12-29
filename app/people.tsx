import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Alert } from '../src/lib/alert';
import { Avatar, Button, Empty, Field, Label, Screen, Small } from '../src/components/ui';
import { cleanHandle, validHandle } from '../src/api/links';
import { myConnections, removeConnection, requestConnection, respondConnection, type Connections, type Person } from '../src/api/social';
import { useAvatars } from '../src/lib/useAvatars';
import { useSession } from '../src/api/session';
import { useStore } from '../src/store';
import { c, space, type } from '../src/theme';

// Friends and family: people you chose to connect with. Nobody can search for you; you add each other by exact handle.
export default function People() {
  const session = useSession((x) => x.session);
  const hasHandle = validHandle(useStore((s) => s.profile.handle));
  const [data, setData] = useState<Connections>({ friends: [], incoming: [], outgoing: [] });
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { if (session) myConnections().then(setData).catch(() => {}); }, [session]);
  useFocusEffect(load);
  const photos = useAvatars([...data.friends, ...data.incoming, ...data.outgoing].map((p) => p.id));

  if (!session) return <Screen><Empty title="Sign in to connect with people" body="Friends and family can see each other\u2019s photos and add each other to groups." action={<Button label="Sign in" onPress={() => router.push('/sign-in')} />} /></Screen>;

  const run = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e: any) { Alert.alert('Something went wrong', e.message); } load(); };
  const add = async () => {
    setBusy(true);
    try {
      const r = await requestConnection(handle);
      setHandle('');
      Alert.alert(r === 'connected' ? 'Connected' : 'Request sent', r === 'connected' ? 'You are now connected.' : 'They will see your request the next time they open the app.');
    } catch (e: any) { Alert.alert('Could not send', e.message); }
    setBusy(false); load();
  };
  const row = (p: Person, actions: React.ReactNode) => (
    <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: c.line }}>
      <Avatar name={p.name} uri={photos[p.id]} />
      <Pressable style={{ flex: 1 }} onPress={() => router.push(`/u/${p.handle}`)}>
        <Text style={type.body}>{p.name || p.handle}</Text>
        <Small>@{p.handle}</Small>
      </Pressable>
      {actions}
    </View>
  );
  const btn = (label: string, onPress: () => void, strong = false) => <Pressable onPress={onPress} hitSlop={8}><Text style={{ fontWeight: strong ? '700' : '500', color: strong ? c.text : c.muted }}>{label}</Text></Pressable>;

  return (
    <Screen>
      <Small style={{ marginBottom: space.md }}>Connect with friends and family by their exact handle. Connected people can see your photo and add you to groups. Nobody can browse or search for you.</Small>
      {!hasHandle && <Small style={{ marginBottom: space.md }}>Choose a handle on your Profile first, so people can find you too.</Small>}
      <Field label="Add by handle" placeholder="their handle" value={handle} onChangeText={setHandle} autoCapitalize="none" autoCorrect={false} onSubmitEditing={add} />
      <Button label="Send request" onPress={add} loading={busy} disabled={!validHandle(cleanHandle(handle)) || !hasHandle} />

      {data.incoming.length > 0 && (
        <>
          <Label>Requests</Label>
          {data.incoming.map((p) => row(p, <View style={{ flexDirection: 'row', gap: 16 }}>{btn('Decline', () => run(() => respondConnection(p.id, false)))}{btn('Accept', () => run(() => respondConnection(p.id, true)), true)}</View>))}
        </>
      )}
      <Label>Friends and family</Label>
      {data.friends.length === 0 ? <Small>No one yet.</Small> : data.friends.map((p) => row(p, btn('Remove', () => Alert.alert(`Remove ${p.name || p.handle}?`, 'They will no longer see your photo or be able to be added to your groups.', [{ text: 'Cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run(() => removeConnection(p.id)) }]))))}
      {data.outgoing.length > 0 && (
        <>
          <Label>Waiting for a reply</Label>
          {data.outgoing.map((p) => row(p, btn('Cancel', () => run(() => removeConnection(p.id)))))}
        </>
      )}
    </Screen>
  );
}

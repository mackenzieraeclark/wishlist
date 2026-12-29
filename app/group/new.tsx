import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Alert } from '../../src/lib/alert';
import { Button, Empty, Field, Label, Screen, Small } from '../../src/components/ui';
import { createGroup, KINDS, type GroupKind } from '../../src/api/social';
import { useSession } from '../../src/api/session';
import { c, radius, space, type } from '../../src/theme';

export default function NewGroup() {
  const session = useSession((x) => x.session);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('family');
  const [busy, setBusy] = useState(false);
  if (!session) return <Screen><Empty title="Sign in to make a group" body="Groups are shared with other people, so they need an account." action={<Button label="Sign in" onPress={() => router.replace('/sign-in')} />} /></Screen>;
  const go = async () => {
    setBusy(true);
    try { const id = await createGroup(name, kind); router.replace(`/group/${id}`); }
    catch (e: any) { Alert.alert('Could not create', e.message); setBusy(false); }
  };
  return (
    <Screen>
      <Field label="Name" placeholder="e.g. Flat 4, Sarah\u2019s shower, Lee family" value={name} onChangeText={setName} maxLength={60} />
      <Label>What is it for?</Label>
      {KINDS.map((k) => (
        <Pressable key={k.kind} onPress={() => setKind(k.kind)} style={{ borderWidth: 1, borderColor: kind === k.kind ? c.text : c.line, borderRadius: radius.md, padding: space.md, marginBottom: space.sm, backgroundColor: kind === k.kind ? c.surface : c.bg }}>
          <Text style={type.h2}>{k.title}</Text>
          <Small style={{ marginTop: 2 }}>{k.blurb}</Small>
        </Pressable>
      ))}
      <View style={{ height: space.md }} />
      <Button label="Create group" onPress={go} loading={busy} disabled={!name.trim()} />
    </Screen>
  );
}

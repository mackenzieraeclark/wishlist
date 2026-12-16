import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Chip, Field, Label, Screen } from '../src/components/ui';
import { useStore } from '../src/store';
import type { ListKind } from '../src/types';

const KINDS: [ListKind, string][] = [['general', 'General'], ['birthday', 'Birthday'], ['holiday', 'Holiday'], ['wedding', 'Wedding'], ['baby', 'Baby']];

export default function NewList() {
  const create = useStore((s) => s.createList);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ListKind>('general');
  const submit = () => {
    const r = create(name, kind);
    if (r.ok) router.replace(`/list/${r.id}`);
    else if (r.reason === 'limit') router.replace('/paywall');
  };
  return (
    <Screen>
      <Field label="Name" placeholder="e.g. My 16th birthday" value={name} onChangeText={setName} autoFocus />
      <Label>Type</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{KINDS.map(([k, t]) => <Chip key={k} label={t} selected={kind === k} onPress={() => setKind(k)} />)}</View>
      <View style={{ height: 24 }} />
      <Button label="Create list" onPress={submit} disabled={!name.trim()} />
    </Screen>
  );
}

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { router } from 'expo-router';
import { Empty, ItemRow, Label, Screen, Small } from '../src/components/ui';
import { useStore } from '../src/store';
import { c, type } from '../src/theme';

export default function Archive() {
  const st = useStore();
  const lists = st.lists.filter((l) => !l.archived);
  const archivedLists = st.lists.filter((l) => l.archived);
  const items = st.items.filter((i) => i.archived);

  const bail = () => router.push('/paywall');
  const restoreItem = (itemId: string) => {
    if (lists.length === 0) return Alert.alert('No active list', 'Create or restore a list first.');
    Alert.alert('Add back to', undefined, [
      ...lists.map((l) => ({ text: l.name, onPress: () => st.restoreItem(itemId, l.id) })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  return (
    <Screen>
      <Small>Archived items are unlimited. Use them as a holding area so your active lists stay focused.</Small>
      <Label>Lists · {archivedLists.length}</Label>
      {archivedLists.length === 0 && <Small>No archived lists.</Small>}
      {archivedLists.map((l) => (
        <View key={l.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: c.line }}>
          <Text style={type.body}>{l.name}</Text>
          <Pressable onPress={() => { const r = st.restoreList(l.id); if (!r.ok) bail(); }}><Text style={{ fontWeight: '600' }}>Restore</Text></Pressable>
        </View>
      ))}
      <Label>Items · {items.length}</Label>
      {items.length === 0 && <Empty title="Nothing archived" />}
      {items.map((i) => (
        <ItemRow key={i.id} item={i} actions={
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Pressable onPress={() => restoreItem(i.id)}><Text style={{ fontWeight: '600', fontSize: 13 }}>Add back</Text></Pressable>
            <Pressable onPress={() => Alert.alert('Delete item?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => st.deleteItem(i.id) }])}><Text style={type.small}>Delete</Text></Pressable>
          </View>
        } />
      ))}
    </Screen>
  );
}

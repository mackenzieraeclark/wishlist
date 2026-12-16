import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../store';
import { c, radius, space, type } from '../theme';
import { Button } from './ui';

// Bottom sheet: "pin" something to one of your lists (like pinning to a board).
export function ListPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (listId: string) => void }) {
  const lists = useStore((s) => s.lists).filter((l) => !l.archived);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} />
      <View style={{ backgroundColor: c.bg, padding: space.md, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: space.xl }}>
        <Text style={[type.h2, { marginBottom: space.md }]}>Add to list</Text>
        {lists.map((l) => (
          <Pressable key={l.id} onPress={() => { onPick(l.id); onClose(); }} style={{ paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: c.line }}>
            <Text style={type.body}>{l.name}</Text>
          </Pressable>
        ))}
        <View style={{ height: space.md }} />
        <Button variant="outline" label="New list" onPress={() => { onClose(); router.push('/new-list'); }} style={{ borderRadius: radius.pill }} />
      </View>
    </Modal>
  );
}

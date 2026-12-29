import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSession } from '../../src/api/session';
import { cloudEnabled } from '../../src/api/supabase';
import { kindTitle, myGroups, type GroupSummary } from '../../src/api/social';
import { Button, Empty, Screen, Small, Title, Label } from '../../src/components/ui';
import { FREE_LIST_LIMIT, useStore } from '../../src/store';
import { c, space, type } from '../../src/theme';

export default function Lists() {
  const lists = useStore((s) => s.lists).filter((l) => !l.archived);
  const items = useStore((s) => s.items);
  const premium = useStore((s) => s.profile.isPremium);
  const inbox = useStore((s) => s.inbox);
  const session = useSession((x) => x.session);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  useFocusEffect(useCallback(() => { if (session) myGroups().then(setGroups).catch(() => {}); }, [session]));
  const full = !premium && lists.length >= FREE_LIST_LIMIT;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title>Lists</Title>
        <Pressable accessibilityLabel="Archive" onPress={() => router.push('/archive')} hitSlop={10}><Ionicons name="archive-outline" size={24} color={c.text} /></Pressable>
      </View>
      {lists.length === 0 ? (
        <Empty title="Start your first list" body="Birthday, holiday, wedding, baby — anything you want people to get right." />
      ) : (
        lists.map((l) => {
          const mine = items.filter((i) => i.listId === l.id && !i.archived);
          return (
            <Pressable key={l.id} onPress={() => router.push(`/list/${l.id}`)} style={{ backgroundColor: c.surface, borderRadius: 14, padding: space.md, marginBottom: space.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={type.h2}>{l.name}</Text>
                <Ionicons name={l.visibility === 'private' ? 'lock-closed-outline' : 'globe-outline'} size={18} color={c.muted} />
              </View>
              <Small style={{ marginTop: 4 }}>
                {mine.length} {mine.length === 1 ? 'item' : 'items'}
                {l.sentAt ? ` · ${mine.filter((i) => i.status === 'purchased').length} purchased` : ''}
              </Small>
            </Pressable>
          );
        })
      )}
      <Small style={{ marginVertical: space.sm }}>{premium ? `${lists.length} lists` : `${lists.length} of ${FREE_LIST_LIMIT} free lists used`}</Small>
      <Button label={full ? 'Unlock unlimited lists' : 'New list'} onPress={() => router.push(full ? '/paywall' : '/new-list')} />
      {cloudEnabled && (
        <>
          <Label>Groups</Label>
          {groups.filter((g) => !g.archived).map((g) => (
            <Pressable key={g.id} onPress={() => router.push(`/group/${g.id}`)} style={{ backgroundColor: c.surface, borderRadius: 14, padding: space.md, marginBottom: space.sm }}>
              <Text style={type.h2}>{g.name}</Text>
              <Small style={{ marginTop: 4 }}>{kindTitle(g.kind)} · {g.memberCount} {g.memberCount === 1 ? 'person' : 'people'}</Small>
            </Pressable>
          ))}
          {groups.length === 0 && <Small style={{ marginBottom: space.sm }}>Share one list with roommates, a shower, your family or a Secret Santa.</Small>}
          <Button variant="outline" label="New group" onPress={() => router.push('/group/new')} />
        </>
      )}
      {inbox.length > 0 && (
        <>
          <Label>Lists sent to you</Label>
          {inbox.map((s) => (
            <Pressable key={s.code} onPress={() => router.push(s.code.length > 12 ? { pathname: '/s', params: { t: s.code } } : { pathname: '/s', params: { d: encodeURIComponent(JSON.stringify(s)) } })} style={{ paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: c.line }}>
              <Text style={type.body}>{s.listName}</Text>
              <Small>from {s.ownerName}</Small>
            </Pressable>
          ))}
        </>
      )}
    </Screen>
  );
}

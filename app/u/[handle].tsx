import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Alert } from '../../src/lib/alert';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Avatar, Chip, Empty, ItemRow, Label, Screen, Small } from '../../src/components/ui';
import { ListPicker } from '../../src/components/ListPicker';
import { brandById } from '../../src/lib/catalog';
import { blockUser, getPublicProfile, reportUser } from '../../src/api/people';
import { cleanHandle, isHttpUrl } from '../../src/api/links';
import { useStore } from '../../src/store';
import { c, space, type } from '../../src/theme';
import type { PublicProfile } from '../../src/types';

type Row = PublicProfile['lists'][number]['items'][number];

export default function Person() {
  const { handle: raw } = useLocalSearchParams<{ handle: string }>();
  const handle = cleanHandle(String(raw ?? ''));
  const me = useStore((s) => s.profile.handle);
  const addItem = useStore((s) => s.addItem);
  const [p, setP] = useState<PublicProfile | null | 'offline' | undefined>(undefined);
  const [saving, setSaving] = useState<Row | null>(null);
  const [saved, setSaved] = useState<string[]>([]);

  useEffect(() => { getPublicProfile(handle).then(setP); }, [handle]);

  const menu = () =>
    Alert.alert(`@${handle}`, undefined, [
      { text: 'Report', onPress: () => Alert.alert('Report this profile', 'What is wrong?', [
        ...['Spam', 'Inappropriate content', 'Pretending to be someone else', 'Something else'].map((reason) => ({
          text: reason,
          onPress: () => reportUser(handle, reason).then(() => Alert.alert('Thanks', 'We will review this profile.'), () => Alert.alert('Could not send', 'Sign in and try again.')),
        })),
        { text: 'Cancel', style: 'cancel' as const },
      ]) },
      { text: 'Block', style: 'destructive', onPress: () => Alert.alert(`Block @${handle}?`, 'You will no longer see each other\u2019s profiles. You can undo this in your profile.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: () => blockUser(handle).then(() => router.back(), () => Alert.alert('Could not block', 'Sign in and try again.')) },
      ]) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  if (p === undefined) return <Screen><Small>Loading…</Small></Screen>;
  if (p === 'offline') return <Screen><Empty title="Can't load profiles" body="Check your connection, or make sure you are signed in to the cloud version of the app." /></Screen>;
  if (p === null) return <Screen><Stack.Screen options={{ title: '' }} /><Empty title="Profile not found" body="It may be private, or the handle may be wrong." /></Screen>;

  const isMe = !!me && me === p.handle;
  const items = p.lists.flatMap((l) => l.items);
  return (
    <Screen>
      <Stack.Screen options={{ title: '', headerRight: () => (isMe ? null : <Pressable onPress={menu} hitSlop={10}><Text style={{ fontSize: 22, letterSpacing: 2 }}>···</Text></Pressable>) }} />
      <View style={{ alignItems: 'center', marginBottom: space.md }}>
        <Avatar name={p.name || p.handle} uri={p.avatar} size={72} />
        <Text style={[type.title, { marginTop: 12, marginBottom: 2 }]}>{p.name || `@${p.handle}`}</Text>
        {p.name ? <Small>@{p.handle}</Small> : null}
        {isMe ? <Small style={{ marginTop: 6 }}>This is how others see your profile.</Small> : null}
      </View>

      <Label>Likes</Label>
      {p.brands.length === 0 ? <Small>No brands yet.</Small> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {p.brands.map((b) => <Chip key={b} label={brandById(b)?.name ?? b} onPress={() => brandById(b) && router.push(`/brand/${b}`)} />)}
        </View>
      )}

      {p.lists.length === 0 && <Empty title="No public lists" />}
      {p.lists.map((l) => (
        <View key={l.id}>
          <Label>{l.name} · {l.items.length}</Label>
          {l.items.length === 0 && <Small>Nothing here yet.</Small>}
          {l.items.map((i) => (
            <ItemRow key={i.id} item={i} actions={
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Pressable onPress={() => setSaving(i)}><Text style={{ fontWeight: '600', fontSize: 13 }}>{saved.includes(i.id) ? 'Saved ✓' : 'Save'}</Text></Pressable>
                {isHttpUrl(i.url) ? <Pressable onPress={() => WebBrowser.openBrowserAsync(i.url)}><Text style={type.small}>View</Text></Pressable> : null}
              </View>
            } />
          ))}
        </View>
      ))}
      {items.length > 0 && <Text style={[type.small, { marginTop: space.md, color: c.muted }]}>Tap Save to add something to one of your own lists.</Text>}

      <ListPicker visible={!!saving} onClose={() => setSaving(null)} onPick={(listId) => {
        if (!saving) return;
        addItem(listId, { title: saving.title, brand: saving.brand, url: isHttpUrl(saving.url) ? saving.url : '', imageUrl: isHttpUrl(saving.imageUrl) ? saving.imageUrl : null, price: saving.price, currency: saving.currency, note: saving.note });
        setSaved((x) => [...x, saving.id]);
      }} />
    </Screen>
  );
}

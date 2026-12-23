import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Alert } from '../../src/lib/alert';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Button, Empty, ItemRow, Label, Screen, Small } from '../../src/components/ui';
import { useStore } from '../../src/store';
import { buildShared, encodeShare, shareUrl } from '../../src/lib/share';
import { c, type } from '../../src/theme';
import { cloudEnabled } from '../../src/api/supabase';
import { useSession } from '../../src/api/session';
import { pullLists, syncNow } from '../../src/api/sync';
import { createShare, shareLink } from '../../src/api/shares';
import { shareText } from '../../src/lib/shareText';
import { offerPush } from '../../src/api/push';
import type { Item } from '../../src/types';

export default function ListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const st = useStore();
  const signedIn = !!useSession((x) => x.session);
  const list = st.lists.find((l) => l.id === id);
  if (!list) return <Screen><Empty title="List not found" /></Screen>;

  const all = st.items.filter((i) => i.listId === list.id && !i.archived);
  const purchased = all.filter((i) => i.status === 'purchased');
  const declined = all.filter((i) => i.status === 'declined');
  const wanted = all.filter((i) => i.status === 'wanted');

  const share = async () => {
    const p = st.profile;
    if (!p.address.line1 || !p.address.postal) {
      Alert.alert('Add your shipping info', 'Enter it once in your profile and every order ships to you.', [{ text: 'Not now' }, { text: 'Open profile', onPress: () => router.push('/profile') }]);
      return;
    }
    if (wanted.length + declined.length === 0) return Alert.alert('Nothing to send', 'Add some items first.');
    const tail = list.visibility === 'private' ? `\n\nAccess code: ${list.code}` : '';
    const head = `${p.name || 'Someone'} shared a wish list with you: ${list.name}\n\n`;
    if (cloudEnabled) {
      if (!signedIn) return Alert.alert('Sign in to send lists', 'Sending needs an account so purchases come back to you.', [{ text: 'Not now' }, { text: 'Sign in', onPress: () => router.push('/sign-in') }]);
      try {
        await syncNow(); // make sure the server has the latest items and address
        const token = await createShare(list.id);
        await pullLists();
        await shareText(head + shareLink(token) + tail);
        offerPush();
      } catch (e: any) {
        Alert.alert('Could not send', e?.message ?? 'Try again.');
      }
      return;
    }
    st.markSent(list.id);
    await shareText(head + shareUrl(buildShared(list, st.items, p)) + tail);
  };

  const togglePrivacy = () => {
    const next = list.visibility === 'public' ? 'private' : 'public';
    const r = st.setVisibility(list.id, next);
    if (!r.ok) router.push('/paywall');
  };

  const menu = () =>
    Alert.alert(list.name, undefined, [
      { text: list.visibility === 'public' ? 'Make private (Premium)' : 'Make public', onPress: togglePrivacy },
      { text: 'Preview as purchaser', onPress: () => router.push({ pathname: '/s', params: { d: encodeShare(buildShared(list, st.items, st.profile)) } }) },
      { text: 'Archive list', onPress: () => { st.archiveList(list.id); router.back(); } },
      { text: 'Delete list', style: 'destructive', onPress: () => Alert.alert('Delete this list?', 'Its items are deleted too. Archive instead to keep them.', [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { st.deleteList(list.id); router.back(); } }]) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const itemActions = (i: Item) => (
    <View style={{ alignItems: 'flex-end', gap: 6 }}>
      {i.status === 'declined' && <Pressable onPress={() => st.relistItem(i.id)}><Text style={{ fontWeight: '600', fontSize: 13 }}>Relist</Text></Pressable>}
      {i.status !== 'purchased' && <Pressable onPress={() => st.archiveItem(i.id)}><Text style={type.small}>Archive</Text></Pressable>}
      {i.url ? <Pressable onPress={() => WebBrowser.openBrowserAsync(i.url)}><Text style={type.small}>View</Text></Pressable> : null}
    </View>
  );

  const section = (title: string, rows: Item[], dim = false) =>
    rows.length === 0 ? null : (
      <>
        <Label>{title} · {rows.length}</Label>
        {rows.map((i) => <ItemRow key={i.id} item={i} dim={dim} actions={itemActions(i)} />)}
      </>
    );

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <Pressable onPress={menu} hitSlop={10}><Text style={{ fontSize: 22, letterSpacing: 2 }}>···</Text></Pressable> }} />
      <Text style={[type.title, { marginBottom: 4 }]}>{list.name}</Text>
      <Small>{list.visibility === 'private' ? `Private · code ${list.code}` : 'Public'}</Small>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
        <Button label="Add item" onPress={() => router.push({ pathname: '/add-item', params: { listId: list.id } })} style={{ flex: 1 }} />
        <Button variant="outline" label="Send list" onPress={share} style={{ flex: 1 }} />
      </View>

      {all.length === 0 && <Empty title="Nothing here yet" body="Add from your feed, or paste a link to any product." />}
      {list.sentAt ? (
        <>
          {section('Purchased', purchased, true)}
          {section('Waiting', wanted)}
          {section('Not purchased', declined)}
        </>
      ) : (
        section('Items', wanted)
      )}
    </Screen>
  );
}

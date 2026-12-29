import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Alert } from '../../src/lib/alert';
import { Avatar, Button, Empty, Field, ItemRow, Label, Screen, Small } from '../../src/components/ui';
import { shareText } from '../../src/lib/shareText';
import { groupLink, isHttpUrl } from '../../src/api/links';
import { getPreview } from '../../src/api/preview';
import { addGroupItem, addMember, createInvite, deleteGroup, drawSecretSanta, getGroup, kindTitle, leaveGroup, myConnections, removeGroupItem, removeMember, revokeInvites, setBought, updateGroup, type GroupItem, type GroupView, type Person } from '../../src/api/social';
import { useAvatars } from '../../src/lib/useAvatars';
import { parsePrice } from '../../src/lib/linkPreview';
import { money } from '../../src/store';
import { c, space, type } from '../../src/theme';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [g, setG] = useState<GroupView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [friends, setFriends] = useState<Person[]>([]);
  const load = useCallback(() => {
    getGroup(id).then((x) => { setG(x); setErr(null); }).catch((e) => setErr(e.message));
  }, [id]);
  useFocusEffect(load);
  const photos = useAvatars(g?.members.map((m) => m.id) ?? []);
  const nameOf = useMemo(() => Object.fromEntries((g?.members ?? []).map((m) => [m.id, m.id === g?.me ? 'You' : m.name || m.handle])), [g]);

  if (err) return <Screen><Empty title="Could not open this group" body={err} /></Screen>;
  if (!g) return <Screen><Small>Loading…</Small></Screen>;
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e: any) { Alert.alert('Something went wrong', e.message); } load(); };

  const invite = async () => {
    try { const t = await createInvite(g.id); await shareText(`Join "${g.name}" on WishList: ${groupLink(t)}`); } catch (e: any) { Alert.alert('Could not make a link', e.message); }
  };
  const showAdd = async () => { setAdding(true); if (g.isOwner) myConnections().then((x) => setFriends(x.friends.filter((f) => !g.members.some((m) => m.id === f.id)))).catch(() => {}); };
  const wishers = g.kind === 'shared' || g.kind === 'registry' ? [] : g.members;
  const forWho = (it: GroupItem) => (it.wishFor ? nameOf[it.wishFor] ?? '' : '');
  const itemRow = (it: GroupItem) => {
    const mine = it.wishFor === g.me;
    const canBuy = g.kind === 'shared' || !mine;
    const bought = it.status === 'purchased';
    const canUndo = bought && (it.purchasedBy === g.me || g.isOwner);
    return (
      <ItemRow key={it.id} item={it} dim={bought} actions={
        <View style={{ alignItems: 'flex-end', gap: 8 }}>
          {bought ? <Small>{it.purchasedBy ? `${nameOf[it.purchasedBy] ?? 'Someone'} bought it` : 'Bought'}</Small> : null}
          {canBuy && !bought ? <Pressable onPress={() => run(() => setBought(it.id, true))}><Text style={{ fontWeight: '600', fontSize: 13 }}>I bought it</Text></Pressable> : null}
          {canUndo ? <Pressable onPress={() => run(() => setBought(it.id, false))}><Text style={type.small}>Undo</Text></Pressable> : null}
          {isHttpUrl(it.url) ? <Pressable onPress={() => WebBrowser.openBrowserAsync(it.url)}><Text style={type.small}>View</Text></Pressable> : null}
          {(it.addedBy === g.me || mine || g.isOwner) ? <Pressable onPress={() => run(() => removeGroupItem(it.id))}><Text style={type.small}>Remove</Text></Pressable> : null}
        </View>
      } />
    );
  };
  const sort = (xs: GroupItem[]) => [...xs].sort((a, b) => Number(a.status === 'purchased') - Number(b.status === 'purchased'));

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <Text style={type.title}>{g.name}</Text>
      <Small style={{ marginBottom: space.md }}>{kindTitle(g.kind)} · {g.members.length} {g.members.length === 1 ? 'person' : 'people'}{g.archived ? ' · archived' : ''}</Small>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: space.md }}>
        {g.members.map((m) => (
          <Pressable key={m.id} style={{ alignItems: 'center', width: 64 }} onPress={() => m.id !== g.me && g.isOwner ? Alert.alert(m.name || m.handle, undefined, [{ text: 'Cancel' }, { text: 'Remove from group', style: 'destructive', onPress: () => run(() => removeMember(g.id, m.id)) }]) : undefined}>
            <Avatar name={m.name || m.handle} uri={photos[m.id]} size={44} />
            <Text style={[type.small, { marginTop: 4 }]} numberOfLines={1}>{m.id === g.me ? 'You' : m.name || m.handle}</Text>
          </Pressable>
        ))}
      </View>
      {g.isOwner && !g.archived && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button variant="outline" label="Invite with a link" onPress={invite} style={{ flex: 1 }} />
          <Button variant="outline" label="Add a friend" onPress={showAdd} style={{ flex: 1 }} />
        </View>
      )}
      {adding && (
        <View style={{ marginTop: 8 }}>
          {friends.length === 0 ? <Small>Everyone you are connected with is already here. Connect with more people from your Profile.</Small> : friends.map((f) => (
            <Pressable key={f.id} onPress={() => run(async () => { await addMember(g.id, f.id); setFriends((x) => x.filter((y) => y.id !== f.id)); })} style={{ paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: c.line }}><Text style={type.body}>Add {f.name || f.handle}</Text></Pressable>
          ))}
        </View>
      )}

      {g.kind === 'secret_santa' && g.santa && (
        <View style={{ backgroundColor: c.surface, borderRadius: 14, padding: space.md, marginTop: space.md }}>
          {g.santa.drawn && g.santa.giftee ? (
            <>
              <Small>You are the Secret Santa for</Small>
              <Text style={type.h2}>{g.santa.giftee.name || g.santa.giftee.handle}</Text>
              <Small style={{ marginTop: 4 }}>Only you can see this. Their wishes are listed below.</Small>
            </>
          ) : (
            <>
              <Text style={type.h2}>Names are not drawn yet</Text>
              <Small style={{ marginTop: 4 }}>{g.isOwner ? 'When everyone has joined, draw names. Even you will not see who has whom. If someone joins or leaves, draw again.' : 'The organiser will draw names once everyone has joined.'}</Small>
              {g.isOwner ? <Button label="Draw names" onPress={() => run(() => drawSecretSanta(g.id))} disabled={g.members.length < 3} style={{ marginTop: 12 }} /> : null}
              {g.isOwner && g.members.length < 3 ? <Small style={{ marginTop: 6 }}>You need at least 3 people.</Small> : null}
            </>
          )}
        </View>
      )}
      {g.santa?.drawn && g.isOwner ? <Button variant="ghost" label="Draw again" onPress={() => Alert.alert('Draw again?', 'Everyone gets a new person.', [{ text: 'Cancel' }, { text: 'Draw again', onPress: () => run(() => drawSecretSanta(g.id)) }])} /> : null}

      {g.split && g.split.total > 0 && (
        <>
          <Label>Splitting the cost</Label>
          <Small style={{ marginBottom: 8 }}>{money(g.split.total, g.currency)} spent · {money(g.split.perPerson, g.currency)} each</Small>
          {g.split.balances.map((b) => (
            <View key={b.userId} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
              <Text style={type.body}>{nameOf[b.userId]}</Text>
              <Text style={type.body}>{b.net === 0 ? 'even' : b.net > 0 ? `is owed ${money(b.net, g.currency)}` : `owes ${money(-b.net, g.currency)}`}</Text>
            </View>
          ))}
          <Small style={{ marginTop: 4 }}>WishList keeps the tally. Settle up between yourselves, however you like.</Small>
        </>
      )}

      <Label>{g.kind === 'shared' ? 'Shopping list' : g.kind === 'registry' ? 'Registry' : 'Wishes'}</Label>
      {g.items.length === 0 ? <Small>Nothing here yet.</Small> : wishers.length === 0 ? sort(g.items).map(itemRow) : (
        wishers.map((m) => {
          const its = g.items.filter((i) => i.wishFor === m.id);
          if (its.length === 0 && m.id !== g.me) return null;
          return (
            <View key={m.id} style={{ marginBottom: space.md }}>
              <Text style={[type.label, { marginBottom: 4 }]}>{m.id === g.me ? 'Your wishes' : `${nameOf[m.id]}\u2019s wishes`}</Text>
              {its.length === 0 ? <Small>Nothing yet.</Small> : sort(its).map(itemRow)}
            </View>
          );
        })
      )}
      {g.hidePurchases && <Small style={{ marginTop: 4 }}>You will not see whether your own wishes were bought. That keeps it a surprise.</Small>}

      {!g.archived && (g.kind !== 'registry' || g.isOwner) && (
        <AddItem group={g} onAdded={load} />
      )}

      <Label>Group</Label>
      {g.isOwner ? (
        <>
          <Button variant="ghost" label="Stop old invite links" onPress={() => run(() => revokeInvites(g.id))} />
          <Button variant="ghost" label={g.archived ? 'Unarchive' : 'Archive'} onPress={() => run(() => updateGroup(g, { archived: !g.archived }))} />
          <Button variant="ghost" label="Delete group" onPress={() => Alert.alert('Delete this group?', 'The list and everyone\u2019s wishes in it are deleted for all members.', [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteGroup(g.id).then(() => router.back(), (e) => Alert.alert('Could not delete', e.message)) }])} />
        </>
      ) : (
        <Button variant="ghost" label="Leave group" onPress={() => Alert.alert('Leave this group?', 'Your wishes in it are removed.', [{ text: 'Cancel' }, { text: 'Leave', style: 'destructive', onPress: () => leaveGroup(g.id).then(() => router.back(), (e) => Alert.alert('Could not leave', e.message)) }])} />
      )}
    </Screen>
  );
}

function AddItem({ group, onAdded }: { group: GroupView; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('');
  const [price, setPrice] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [forId, setForId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fetchIt = async () => {
    setBusy(true);
    try { const p = await getPreview(url.trim()); setUrl(p.url); setTitle(p.title ?? title); setImage(p.imageUrl); if (p.price != null) setPrice(String(p.price)); setBrand(p.brand ?? brand); }
    catch { Alert.alert('Could not read that page', 'Type the name and price in instead.'); }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true);
    try {
      await addGroupItem(group.id, { title: title.trim(), brand: brand.trim(), url: url.trim(), imageUrl: image, price: parsePrice(price), currency: group.currency, note: '' }, group.kind === 'family' && group.isOwner ? forId : null);
      setUrl(''); setTitle(''); setBrand(''); setPrice(''); setImage(null); setForId(null); setOpen(false); onAdded();
    } catch (e: any) { Alert.alert('Could not add', e.message); }
    setBusy(false);
  };
  if (!open) return <Button label={group.kind === 'shared' ? 'Add to the list' : group.kind === 'registry' ? 'Add to the registry' : 'Add a wish'} onPress={() => setOpen(true)} style={{ marginTop: space.md }} />;
  return (
    <View style={{ marginTop: space.md }}>
      <Field label="Product link" placeholder="Paste a link from any store" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" onSubmitEditing={fetchIt} />
      <Button variant="outline" label="Fetch details" onPress={fetchIt} loading={busy} disabled={!url.trim()} />
      <View style={{ height: 12 }} />
      <Field label="Name" value={title} onChangeText={setTitle} />
      <Field label="Brand" value={brand} onChangeText={setBrand} />
      <Field label={`Price (${group.currency})`} value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
      {group.kind === 'family' && group.isOwner && (
        <>
          <Label>For</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {group.members.map((m) => <Pressable key={m.id} onPress={() => setForId(m.id === group.me ? null : m.id)} style={{ borderWidth: 1, borderColor: (forId ?? group.me) === m.id ? c.text : c.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}><Text style={type.body}>{m.id === group.me ? 'Me' : m.name || m.handle}</Text></Pressable>)}
          </View>
        </>
      )}
      <Button label="Add" onPress={save} loading={busy} disabled={!title.trim()} />
    </View>
  );
}

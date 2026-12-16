import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Button, Empty, ItemRow, Label, Screen, Small } from '../src/components/ui';
import { decodeShare } from '../src/lib/share';
import { money, useStore } from '../src/store';
import { c, space, type } from '../src/theme';

// What the person buying sees: one list, one place, no account needed.
export default function SharedList() {
  const { d } = useLocalSearchParams<{ d?: string }>();
  const shared = useMemo(() => decodeShare(d), [d]);
  const receive = useStore((s) => s.receive);
  const resolve = useStore((s) => s.resolveInbox);
  const [removed, setRemoved] = useState<string[]>([]);
  const [bought, setBought] = useState<string[]>([]);

  useEffect(() => { if (shared) receive(shared); }, [shared, receive]);
  if (!shared) return <Screen><Empty title="This link isn't valid" body="Ask the sender to share their list again." /></Screen>;

  const keep = shared.items.filter((i) => !removed.includes(i.id));
  const total = keep.reduce((n, i) => n + (i.price ?? 0), 0);
  const brands = [...new Set(keep.map((i) => i.brand))];
  const a = shared.ships;
  const addressText = [a.name, a.line1, a.line2, `${a.city}, ${a.region} ${a.postal}`, a.country, a.phone].filter((x) => x && x.trim() && x.trim() !== ',').join('\n');

  const copyAddress = async () => { await Clipboard.setStringAsync(addressText); Alert.alert('Copied', 'Shipping address copied. Paste it at checkout.'); };

  const finish = () => {
    const ids = keep.map((i) => i.id);
    Alert.alert('Finish?', `${ids.length} ordered, ${removed.length} left off. ${shared.ownerName} will see which is which.`, [
      { text: 'Back' },
      { text: 'Finish', onPress: () => { resolve(shared.code, ids, removed); router.back(); } },
    ]);
  };

  return (
    <Screen>
      <Text style={[type.title, { marginBottom: 4 }]}>{shared.listName}</Text>
      <Small>from {shared.ownerName}{shared.ownerHandle ? ` (@${shared.ownerHandle})` : ''}</Small>

      <Label>Ships to</Label>
      <View style={{ backgroundColor: c.surface, borderRadius: 14, padding: space.md }}>
        <Text style={type.body}>{addressText || 'No address provided'}</Text>
        {addressText ? <Pressable onPress={copyAddress} style={{ marginTop: 8 }}><Text style={{ fontWeight: '600' }}>Copy address</Text></Pressable> : null}
      </View>

      <Label>Items · {keep.length}</Label>
      {shared.items.map((i) => {
        const off = removed.includes(i.id);
        return (
          <ItemRow key={i.id} item={i} dim={off} actions={
            <Pressable onPress={() => setRemoved((r) => (off ? r.filter((x) => x !== i.id) : [...r, i.id]))}>
              <Text style={{ fontWeight: '600', fontSize: 13 }}>{off ? 'Put back' : 'Remove'}</Text>
            </Pressable>
          } />
        );
      })}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md }}>
        <Text style={type.h2}>Total</Text>
        <Text style={type.h2}>{money(total)}</Text>
      </View>
      <Small style={{ marginTop: 4 }}>Before tax and shipping. Each brand charges you on its own site.</Small>

      <Label>Check out by brand</Label>
      {brands.map((b) => {
        const rows = keep.filter((i) => i.brand === b);
        const done = rows.every((r) => bought.includes(r.id));
        return (
          <View key={b} style={{ marginBottom: space.sm }}>
            <Button variant={done ? 'ghost' : 'outline'} label={done ? `${b} ✓` : `${b} · ${rows.length} item${rows.length > 1 ? 's' : ''}`} onPress={async () => {
              for (const r of rows) if (r.url) await WebBrowser.openBrowserAsync(r.url);
              setBought((x) => [...new Set([...x, ...rows.map((r) => r.id)])]);
            }} />
          </View>
        );
      })}
      <View style={{ height: space.md }} />
      <Button label="I'm done" onPress={finish} disabled={keep.length === 0 && removed.length === 0} />
    </Screen>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Button, Empty, ItemRow, Label, Screen, Small } from '../src/components/ui';
import { decodeShare } from '../src/lib/share';
import { fetchShared, fulfil } from '../src/api/shares';
import { uuid } from '../src/api/mappers';
import { isHttpUrl } from '../src/api/links';
import { Field } from '../src/components/ui';
import type { SharedList } from '../src/types';
import { money, useStore } from '../src/store';
import { c, space, type } from '../src/theme';

// What the person buying sees: one list, one place, no account needed.
export default function SharedListScreen() {
  const { d, t, c: codeParam } = useLocalSearchParams<{ d?: string; t?: string; c?: string }>();
  const legacy = useMemo(() => decodeShare(d), [d]);
  const receive = useStore((s) => s.receive);
  const resolve = useStore((s) => s.resolveInbox);
  const [shared, setShared] = useState<SharedList | null>(legacy);
  const [status, setStatus] = useState<'loading' | 'ready' | 'code' | 'error'>(t ? 'loading' : 'ready');
  const [problem, setProblem] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [bought, setBought] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const key = useMemo(() => uuid(), []); // one key per visit, so a retried submit cannot double-apply

  const load = async (c?: string) => {
    if (!t) return;
    setStatus('loading');
    const r = await fetchShared(t, c);
    if (r.ok) { setShared(r.list); setStatus('ready'); receive(r.list); return; }
    if (r.error === 'code_required' || r.error === 'bad_code') { setProblem(r.error === 'bad_code' ? 'That code is not right.' : null); setStatus('code'); return; }
    setProblem(r.error === 'locked' ? 'Too many tries. Wait 15 minutes and try again.' : r.error === 'offline' ? 'Could not reach the server. Check your connection.' : 'This link is no longer active.');
    setStatus('error');
  };
  useEffect(() => { if (t) load(codeParam); else if (legacy) receive(legacy); }, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  if (status === 'loading') return <Screen><Small>Loading…</Small></Screen>;
  if (status === 'code') return (
    <Screen>
      <Text style={[type.title, { marginBottom: 8 }]}>Private list</Text>
      <Small style={{ marginBottom: 16 }}>Enter the access code you were sent.</Small>
      <Field label="Access code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} autoFocus />
      {problem ? <Small style={{ marginBottom: 12 }}>{problem}</Small> : null}
      <Button label="Open list" disabled={code.trim().length < 6} onPress={() => load(code)} />
    </Screen>
  );
  if (status === 'error' || !shared) return <Screen><Empty title={problem ?? "This link isn't valid"} body="Ask the sender to share their list again." /></Screen>;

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
      {
        text: 'Finish',
        onPress: async () => {
          if (!t) { resolve(shared.code, ids, removed); router.back(); return; }
          setBusy(true);
          try {
            const r = await fulfil(t, code || codeParam || undefined, ids, removed, key);
            if (r.alreadyTaken.length) Alert.alert('Already bought', `${r.alreadyTaken.length} item(s) were just bought by someone else. Cancel those orders if you placed them.`, [{ text: 'OK', onPress: () => router.back() }]);
            else router.back();
          } catch {
            Alert.alert('Could not save', 'Check your connection and tap Finish again. Nothing will be counted twice.');
          } finally { setBusy(false); }
        },
      },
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
              for (const r of rows) if (isHttpUrl(r.url)) await WebBrowser.openBrowserAsync(r.url);
              setBought((x) => [...new Set([...x, ...rows.map((r) => r.id)])]);
            }} />
          </View>
        );
      })}
      <View style={{ height: space.md }} />
      <Button label="I'm done" onPress={finish} loading={busy} disabled={keep.length === 0 && removed.length === 0} />
    </Screen>
  );
}

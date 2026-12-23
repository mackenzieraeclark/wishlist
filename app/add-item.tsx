import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Button, Chip, Field, Label, Screen, Small, Thumb } from '../src/components/ui';
import { hostBrand, parsePrice } from '../src/lib/linkPreview';
import { getPreview } from '../src/api/preview';
import { brandByName, BRANDS } from '../src/lib/catalog';
import { useStore } from '../src/store';
import { c, type } from '../src/theme';

export default function AddItem() {
  const { listId } = useLocalSearchParams<{ listId?: string }>();
  const lists = useStore((s) => s.lists).filter((l) => !l.archived);
  const addItem = useStore((s) => s.addItem);
  const [target, setTarget] = useState(listId ?? lists[0]?.id ?? '');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [note, setNote] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [fetched, setFetched] = useState(false);

  const load = async (raw = url) => {
    setBusy(true);
    setMsg(null);
    try {
      const p = await getPreview(raw);
      setUrl(p.url);
      setTitle(p.title ?? '');
      setImage(p.imageUrl);
      setPrice(p.price != null ? String(p.price) : '');
      if (p.currency) setCurrency(p.currency);
      const host = hostBrand(p.url);
      setBrand(brandByName(p.brand ?? '')?.name ?? BRANDS.find((b) => p.url.includes(b.domain))?.name ?? (host || p.brand || ''));
      setFetched(true);
      if (!p.title && !p.imageUrl) setMsg("We couldn't read that page. Fill in the details below.");
      else if (p.price == null) setMsg('No price found. You can type one in.');
    } catch (e: any) {
      setFetched(true);
      setMsg(e?.name === 'AbortError' ? 'The site took too long. Fill in the details below.' : `${e?.message ?? 'Could not load that link.'} Fill in the details below.`);
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    const t = (await Clipboard.getStringAsync()).trim();
    if (t) { setUrl(t); load(t); }
  };

  const save = () => {
    const r = addItem(target, { title, brand, url, imageUrl: image, price: parsePrice(price), currency, note });
    if (r.ok) router.back();
  };

  if (lists.length === 0) {
    return <Screen><Text style={type.body}>Create a list first.</Text><View style={{ height: 16 }} /><Button label="New list" onPress={() => router.replace('/new-list')} /></Screen>;
  }

  return (
    <Screen>
      <Field label="Product link" placeholder="Paste a link from any store" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" onSubmitEditing={() => load()} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button variant="outline" label="Paste" onPress={paste} style={{ flex: 1 }} />
        <Button label="Fetch" onPress={() => load()} loading={busy} disabled={!url.trim()} style={{ flex: 1 }} />
      </View>
      {msg ? <Small style={{ marginTop: 10 }}>{msg}</Small> : null}

      {fetched && (
        <>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 20, marginBottom: 16, alignItems: 'center' }}>
            <Thumb uri={image} size={88} />
            <Small style={{ flex: 1 }}>{image ? 'Photo found' : 'No photo found'}</Small>
          </View>
          <Field label="Name" value={title} onChangeText={setTitle} />
          <Field label="Brand" value={brand} onChangeText={setBrand} />
          <Field label={`Price (${currency})`} value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
          <Field label="Size, color, notes" placeholder="e.g. Women's 8, black" value={note} onChangeText={setNote} />
          <Label>Add to</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 }}>
            {lists.map((l) => <Chip key={l.id} label={l.name} selected={target === l.id} onPress={() => setTarget(l.id)} />)}
          </View>
          <Button label="Add to list" onPress={save} disabled={!title.trim() || !target} />
        </>
      )}
    </Screen>
  );
}

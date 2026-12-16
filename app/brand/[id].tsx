import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Button, Empty, Monogram, Screen, Small } from '../../src/components/ui';
import { ListPicker } from '../../src/components/ListPicker';
import { PRODUCTS, brandById } from '../../src/lib/catalog';
import { money, useStore } from '../../src/store';
import { c, type } from '../../src/theme';

export default function BrandScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const brand = brandById(id);
  const connected = useStore((s) => s.brands.includes(id));
  const toggle = useStore((s) => s.toggleBrand);
  const addItem = useStore((s) => s.addItem);
  const [pick, setPick] = useState<string | null>(null);
  if (!brand) return <Screen><Empty title="Brand not found" /></Screen>;
  const products = PRODUCTS.filter((p) => p.brandId === brand.id);
  const product = products.find((p) => p.id === pick);
  return (
    <Screen>
      <Stack.Screen options={{ title: brand.name }} />
      <View style={{ alignItems: 'center', marginBottom: 16 }}>
        <Monogram name={brand.name} size={72} />
        <Text style={[type.title, { marginTop: 12, marginBottom: 2 }]}>{brand.name}</Text>
        <Small>{brand.category}</Small>
      </View>
      <Button label={connected ? 'Connected' : 'Connect'} variant={connected ? 'outline' : 'solid'} onPress={() => toggle(brand.id)} />
      <Button label={`Open ${brand.domain}`} variant="ghost" onPress={() => WebBrowser.openBrowserAsync(`https://${brand.domain}`)} />
      <Small style={{ marginVertical: 8 }}>Sample products</Small>
      {products.map((p) => (
        <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: c.line }}>
          <View><Text style={type.body}>{p.title}</Text><Small>{money(p.price)}</Small></View>
          <Pressable onPress={() => setPick(p.id)}><Text style={{ fontWeight: '600' }}>Add</Text></Pressable>
        </View>
      ))}
      <ListPicker visible={!!product} onClose={() => setPick(null)} onPick={(listId) => product && addItem(listId, { title: product.title, brand: brand.name, url: product.url, imageUrl: null, price: product.price, currency: 'USD', note: '' })} />
    </Screen>
  );
}

import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Empty, Monogram, Screen, Title } from '../../src/components/ui';
import { ListPicker } from '../../src/components/ListPicker';
import { PRODUCTS, brandById } from '../../src/lib/catalog';
import { money, useStore } from '../../src/store';
import { c, space, type } from '../../src/theme';

export default function Feed() {
  const brands = useStore((s) => s.brands);
  const addItem = useStore((s) => s.addItem);
  const [pick, setPick] = useState<string | null>(null);
  const products = PRODUCTS.filter((p) => brands.includes(p.brandId));
  const product = PRODUCTS.find((p) => p.id === pick);

  return (
    <Screen>
      <Title>Feed</Title>
      {brands.length === 0 ? (
        <Empty title="Connect your favorite brands" body="Your feed is built from the brands you follow." action={<Button label="Browse brands" onPress={() => router.push('/brands')} />} />
      ) : (
        <>
          <Text style={[type.small, { marginBottom: space.md }]}>Sample products. Live brand feeds are not connected yet.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {products.map((p) => {
              const b = brandById(p.brandId)!;
              return (
                <View key={p.id} style={{ width: '48%', backgroundColor: c.surface, borderRadius: 14, padding: space.md, minHeight: 170, justifyContent: 'space-between' }}>
                  <Pressable onPress={() => router.push(`/brand/${b.id}`)}><Monogram name={b.name} size={36} /></Pressable>
                  <View>
                    <Text style={type.small}>{b.name}</Text>
                    <Text style={[type.body, { fontWeight: '600' }]} numberOfLines={2}>{p.title}</Text>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                      <Text style={type.small}>{money(p.price)}</Text>
                      <Pressable accessibilityLabel={`Add ${p.title} to a list`} hitSlop={10} onPress={() => setPick(p.id)}><Ionicons name="add-circle" size={28} color={c.text} /></Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}
      <ListPicker
        visible={!!product}
        onClose={() => setPick(null)}
        onPick={(listId) => product && addItem(listId, { title: product.title, brand: brandById(product.brandId)!.name, url: product.url, imageUrl: null, price: product.price, currency: 'USD', note: '' })}
      />
    </Screen>
  );
}

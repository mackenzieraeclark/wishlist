import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Chip, Field, Monogram, Screen, Title } from '../../src/components/ui';
import { BRANDS, searchBrands } from '../../src/lib/catalog';
import { useStore } from '../../src/store';
import { c, space, type } from '../../src/theme';

export default function Brands() {
  const [q, setQ] = useState('');
  const connected = useStore((s) => s.brands);
  const toggle = useStore((s) => s.toggleBrand);
  const results = searchBrands(q);
  return (
    <Screen>
      <Title>Brands</Title>
      <Field placeholder="Search brands or categories" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} />
      {results.length === 0 ? (
        <View>
          <Text style={type.body}>Don't see it?</Text>
          <Text style={[type.small, { marginVertical: 6 }]}>Paste a link to any product and we'll grab the photo and price.</Text>
          <Chip label="Add by link" selected onPress={() => router.push('/add-item')} />
        </View>
      ) : (
        results.map((b) => {
          const on = connected.includes(b.id);
          return (
            <Pressable key={b.id} onPress={() => router.push(`/brand/${b.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: c.line }}>
              <Monogram name={b.name} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>{b.name}</Text>
                <Text style={type.small}>{b.category}</Text>
              </View>
              <Chip label={on ? 'Connected' : 'Connect'} selected={on} onPress={() => toggle(b.id)} />
            </Pressable>
          );
        })
      )}
      <Text style={[type.small, { marginTop: space.lg }]}>{BRANDS.length} brands · {connected.length} connected</Text>
    </Screen>
  );
}

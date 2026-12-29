import React from 'react';
import { Pressable, Text, View, StyleSheet, ScrollView, ActivityIndicator, TextInput, TextInputProps, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { c, radius, space, type } from '../theme';
import type { Item } from '../types';
import { money } from '../store';

export function Screen({ children, scroll = true, pad = true, edges = ['top'] as ('top' | 'bottom')[] }: { children: React.ReactNode; scroll?: boolean; pad?: boolean; edges?: ('top' | 'bottom')[] }) {
  const body = scroll ? (
    <ScrollView contentContainerStyle={[pad && { padding: space.md }, { paddingBottom: space.xl * 2 }]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, pad && { padding: space.md }]}>{children}</View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={edges}>
      {body}
    </SafeAreaView>
  );
}

export const Title = ({ children }: { children: React.ReactNode }) => <Text style={[type.title, { marginBottom: space.md }]}>{children}</Text>;
export const Label = ({ children }: { children: React.ReactNode }) => <Text style={[type.label, { marginTop: space.lg, marginBottom: space.sm }]}>{children}</Text>;
export const Small = ({ children, style }: { children: React.ReactNode; style?: object }) => <Text style={[type.small, style]}>{children}</Text>;

export function Button({ label, onPress, variant = 'solid', disabled, loading, style }: { label: string; onPress: () => void; variant?: 'solid' | 'outline' | 'ghost'; disabled?: boolean; loading?: boolean; style?: ViewStyle }) {
  const solid = variant === 'solid';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        solid && { backgroundColor: c.text },
        variant === 'outline' && { borderWidth: 1, borderColor: c.text },
        (disabled || loading) && { opacity: 0.4 },
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={solid ? c.inverse : c.text} /> : <Text style={[s.btnText, { color: solid ? c.inverse : c.text }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: space.md }}>
      {label ? <Text style={[type.label, { marginBottom: 6 }]}>{label}</Text> : null}
      <TextInput placeholderTextColor={c.muted} style={[s.input, style]} {...rest} />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, selected && { backgroundColor: c.text, borderColor: c.text }]}>
      <Text style={{ fontSize: 13, fontWeight: '500', color: selected ? c.inverse : c.text }}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ name, onPress, label }: { name: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string }) {
  return (
    <Pressable accessibilityLabel={label} hitSlop={10} onPress={onPress} style={{ padding: 6 }}>
      <Ionicons name={name} size={22} color={c.text} />
    </Pressable>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', padding: space.xl }}>
      <Text style={[type.h2, { textAlign: 'center' }]}>{title}</Text>
      {body ? <Text style={[type.small, { textAlign: 'center', marginTop: 6, marginBottom: space.md }]}>{body}</Text> : null}
      {action}
    </View>
  );
}

export function Monogram({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.text, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.inverse, fontWeight: '700', fontSize: size * 0.4 }}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function Avatar({ name, uri, size = 44 }: { name: string; uri?: string | null; size?: number }) {
  return uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface }} contentFit="cover" accessibilityLabel={`${name}'s photo`} /> : <Monogram name={name || '?'} size={size} />;
}

export function Thumb({ uri, size = 64 }: { uri: string | null; size?: number }) {
  return uri ? (
    <Image source={{ uri }} style={{ width: size, height: size, borderRadius: radius.sm, backgroundColor: c.surface }} contentFit="cover" />
  ) : (
    <View style={{ width: size, height: size, borderRadius: radius.sm, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="image-outline" size={size * 0.35} color={c.muted} />
    </View>
  );
}

export function ItemRow({ item, actions, dim }: { item: Pick<Item, 'title' | 'brand' | 'imageUrl' | 'price' | 'currency' | 'note'>; actions?: React.ReactNode; dim?: boolean }) {
  return (
    <View style={[s.row, dim && { opacity: 0.55 }]}>
      <Thumb uri={item.imageUrl} />
      <View style={{ flex: 1 }}>
        <Text style={[type.small, { textTransform: 'uppercase', letterSpacing: 0.6 }]} numberOfLines={1}>{item.brand}</Text>
        <Text style={type.body} numberOfLines={2}>{item.title}</Text>
        <Text style={type.small} numberOfLines={1}>{[money(item.price, item.currency), item.note].filter(Boolean).join(' · ')}</Text>
      </View>
      {actions}
    </View>
  );
}

const s = StyleSheet.create({
  btn: { minHeight: 50, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  btnText: { fontSize: 15, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.text, backgroundColor: c.bg },
  chip: { borderWidth: 1, borderColor: c.line, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
});

import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { c } from '../../src/theme';

const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: import("react-native").ColorValue; size: number }) => <Ionicons name={name} size={size} color={color as string} />;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.text, tabBarInactiveTintColor: c.muted, tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line }, tabBarLabelStyle: { fontSize: 11 } }}>
      <Tabs.Screen name="index" options={{ title: 'Feed', tabBarIcon: icon('grid-outline') }} />
      <Tabs.Screen name="brands" options={{ title: 'Brands', tabBarIcon: icon('search-outline') }} />
      <Tabs.Screen name="lists" options={{ title: 'Lists', tabBarIcon: icon('heart-outline') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-outline') }} />
    </Tabs>
  );
}

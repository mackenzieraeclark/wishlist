import React, { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { Platform } from 'react-native';
import { AlertHost } from '../src/lib/alert';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { c } from '../src/theme';
import * as Notifications from 'expo-notifications';
import { initSession } from '../src/api/session';
import { openFromNotification, setupNotifications } from '../src/api/push';

export default function RootLayout() {
  // Deep links (wishlist://s?d=...) are handled by expo-router; this just covers a cold start edge.
  useEffect(() => {
    Linking.getInitialURL().catch(() => null);
    initSession().catch(() => null);
    if (Platform.OS === 'web') return;
    setupNotifications();
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    Notifications.getLastNotificationResponseAsync().then(openFromNotification).catch(() => null);
    return () => sub.remove();
  }, []);
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AlertHost />
      <Stack screenOptions={{ headerShadowVisible: false, headerTintColor: c.text, headerStyle: { backgroundColor: c.bg }, headerTitleStyle: { fontWeight: '600' }, contentStyle: { backgroundColor: c.bg }, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="list/[id]" options={{ title: '' }} />
        <Stack.Screen name="brand/[id]" options={{ title: '' }} />
        <Stack.Screen name="u/[handle]" options={{ title: '' }} />
        <Stack.Screen name="s" options={{ title: 'Shared list' }} />
        <Stack.Screen name="people" options={{ title: 'Friends and family' }} />
        <Stack.Screen name="group/new" options={{ title: 'New group', presentation: 'modal' }} />
        <Stack.Screen name="group/[id]" options={{ title: '' }} />
        <Stack.Screen name="g" options={{ title: 'Join group' }} />
        <Stack.Screen name="archive" options={{ title: 'Archive' }} />
        <Stack.Screen name="new-list" options={{ title: 'New list', presentation: 'modal' }} />
        <Stack.Screen name="add-item" options={{ title: 'Add item', presentation: 'modal' }} />
        <Stack.Screen name="sign-in" options={{ title: 'Sign in', presentation: 'modal' }} />
        <Stack.Screen name="paywall" options={{ title: '', presentation: 'modal' }} />
      </Stack>
    </SafeAreaProvider>
  );
}

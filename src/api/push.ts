import { Platform } from 'react-native';
import { Alert } from '../lib/alert';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { supabase } from './supabase';

const TOKEN_KEY = 'push-token';   // present = the user turned notifications on for this device
const ASKED_KEY = 'push-asked';   // we already offered once; don't nag

/** Call once at startup: how to show a push while the app is open, and the Android channel. */
export function setupNotifications() {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', { name: 'List activity', importance: Notifications.AndroidImportance.DEFAULT }).catch(() => {});
  }
}

export type EnableResult = 'enabled' | 'denied' | 'unsupported' | 'signed-out' | 'error';

export async function enablePush(): Promise<EnableResult> {
  if (!supabase || Platform.OS === 'web') return 'unsupported';
  if (!Device.isDevice) return 'unsupported'; // simulators cannot receive remote pushes
  const { data } = await supabase.auth.getSession();
  if (!data.session) return 'signed-out';

  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return 'denied';

  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    if (error) throw error;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return 'enabled';
  } catch {
    return 'error';
  }
}

/** Server-side only: stop this phone getting the current user's pushes (used on sign-out). Keeps the device preference. */
export async function unregisterToken() {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token && supabase) await supabase.rpc('unregister_push_token', { p_token: token }).then(() => {}, () => {});
}

export async function disablePush() {
  await unregisterToken();
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/** After sign-in: if this device had notifications on, attach the token to whoever signed in. */
export async function resyncPush() {
  if (await AsyncStorage.getItem(TOKEN_KEY)) await enablePush();
}

export async function isPushEnabled(): Promise<boolean> {
  if (!(await AsyncStorage.getItem(TOKEN_KEY))) return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Ask once, at the moment it makes sense (right after sending a list). */
export async function offerPush() {
  if (!Device.isDevice || (await AsyncStorage.getItem(ASKED_KEY)) || (await isPushEnabled())) return;
  await AsyncStorage.setItem(ASKED_KEY, '1');
  Alert.alert('Know when they buy?', 'We\u2019ll let you know when someone finishes shopping your list. Item names never appear on your lock screen.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Turn on', onPress: () => { enablePush(); } },
  ]);
}

/** Tapping a notification opens the list it is about. */
const handled = new Set<string>();
export function openFromNotification(response: Notifications.NotificationResponse | null) {
  if (!response) return;
  const id = response.notification.request.identifier;
  if (handled.has(id)) return;
  handled.add(id);
  const listId = response.notification.request.content.data?.listId;
  if (typeof listId === 'string') setTimeout(() => { try { router.push(`/list/${listId}`); } catch { /* router not ready */ } }, 300);
}

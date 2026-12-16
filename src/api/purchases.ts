import { AppState, Platform } from 'react-native';
import Purchases, { PurchasesPackage } from 'react-native-purchases';
import { supabase } from './supabase';
import { useSession } from './session';
import { useStore } from '../store';

const key = Platform.select({ ios: process.env.EXPO_PUBLIC_RC_IOS_KEY, android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY });
/** False until RevenueCat keys are in .env; the paywall then explains instead of failing. */
export const purchasesEnabled = !!key;

let configured = false;
function configure() {
  if (!key || configured) return false;
  Purchases.configure({ apiKey: key });
  configured = true;
  return true;
}

/** Tie purchases to the Supabase user id: the webhook uses it to find the right profile. */
export async function identify(userId: string) {
  configure();
  if (configured) await Purchases.logIn(userId).catch(() => {});
}
export async function unidentify() {
  if (configured && !(await Purchases.isAnonymous().catch(() => true))) await Purchases.logOut().catch(() => {});
}

export async function loadPackages(): Promise<PurchasesPackage[]> {
  configure();
  const o = await Purchases.getOfferings();
  return o.current?.availablePackages ?? [];
}

export async function buy(pkg: PurchasesPackage): Promise<'purchased' | 'cancelled'> {
  try {
    await Purchases.purchasePackage(pkg);
    return 'purchased';
  } catch (e: any) {
    if (e?.userCancelled) return 'cancelled';
    throw e;
  }
}
export const restore = () => Purchases.restorePurchases();

/** The server is the source of truth for Plus; this copies it into the local store. */
export async function refreshPlus(): Promise<boolean | null> {
  const uid = useSession.getState().session?.user.id;
  if (!supabase || !uid) return null;
  const { data, error } = await supabase.from('profiles').select('is_plus').eq('id', uid).single();
  if (error || !data) return null;
  if (useStore.getState().profile.isPremium !== data.is_plus) useStore.getState().setPremium(data.is_plus);
  return data.is_plus;
}

/** After a purchase the webhook takes a moment; poll until the server says Plus (or give up). */
export async function waitForPlus(timeoutMs = 20000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await refreshPlus()) return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

let watching = false;
/** Pick up renewals / expiries that happened while the app was closed. */
export function watchPlus() {
  if (watching) return;
  watching = true;
  AppState.addEventListener('change', (s) => { if (s === 'active') refreshPlus().catch(() => {}); });
}

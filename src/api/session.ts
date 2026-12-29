import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as AppleAuth from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { setPendingName, setSyncErrorHandler, startSync, stopSync } from './sync';
import { appleFullName, parseAuthCallback } from './oauth';
import { identify, unidentify, watchPlus } from './purchases';
import { resyncPush, unregisterToken } from './push';
import { useStore } from '../store';

interface SessionState { session: Session | null; ready: boolean; syncError: string | null }
export const useSession = create<SessionState>(() => ({ session: null, ready: !supabase, syncError: null }));
setSyncErrorHandler((e) => useSession.setState({ syncError: `${e.where}: ${e.message}` }));

let started = false;
export async function initSession() {
  if (!supabase || started) return;
  started = true;
  const { data } = await supabase.auth.getSession();
  useSession.setState({ session: data.session, ready: true });
  watchPlus();
  if (data.session) { resyncPush(); identify(data.session.user.id); startSync(data.session.user.id).catch(() => {}); }
  supabase.auth.onAuthStateChange((event, session) => {
    useSession.setState({ session, ready: true });
    if (event === 'SIGNED_IN' && session) { resyncPush(); identify(session.user.id); startSync(session.user.id).catch(() => {}); }
    if (event === 'SIGNED_OUT') { unidentify(); stopSync(); useStore.getState().reset(); }
  });
}

export const sendCode = async (email: string) => {
  const { error } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw error;
};
export const verifyCode = async (email: string, token: string) => {
  const { error } = await supabase!.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'email' });
  if (error) throw error;
};
// For App Review and staff: an account created in the Supabase dashboard with a password. Never creates accounts.
export const signInWithPassword = async (email: string, password: string) => {
  const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error('That email and password did not match.');
};
export const signOut = async () => {
  await unregisterToken(); // the next person on this phone must not receive this account's pushes
  return supabase!.auth.signOut();
};
export const deleteAccount = async () => {
  // Server function: revokes the Sign in with Apple token (if any), then deletes the account and all its data.
  const { error } = await supabase!.functions.invoke('delete-account');
  if (error) throw new Error('We could not delete your account right now. Please try again, or contact support.');
  await supabase!.auth.signOut({ scope: 'local' }).catch(() => {});   // the user no longer exists server-side
};

WebBrowser.maybeCompleteAuthSession();

export const appleAvailable = async () => Platform.OS === 'ios' && (await AppleAuth.isAvailableAsync().catch(() => false));

/** Native Sign in with Apple (iOS). Returns false if the user cancelled. */
export async function signInWithApple(): Promise<boolean> {
  const raw = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  try {
    const cred = await AppleAuth.signInAsync({
      requestedScopes: [AppleAuth.AppleAuthenticationScope.FULL_NAME, AppleAuth.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    if (!cred.identityToken) throw new Error('Apple did not return an identity token.');
    setPendingName(appleFullName(cred.fullName));
    const { error } = await supabase!.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken, nonce: raw });
    if (error) throw error;
    // Hand Apple's one-time code to the server so the account can be revoked with Apple if it is ever deleted.
    // Best effort: signing in must never fail because of this.
    if (cred.authorizationCode) supabase!.functions.invoke('apple-link', { body: { authorizationCode: cred.authorizationCode } }).catch(() => {});
    return true;
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return false;
    throw e;
  }
}

/** Google via Supabase's browser flow (PKCE). Returns false if the user closed the browser. */
export async function signInWithGoogle(): Promise<boolean> {
  const redirectTo = Linking.createURL('auth-callback');
  const { data, error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error || !data.url) throw error ?? new Error('Could not start Google sign-in.');
  const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (res.type !== 'success') return false;
  const { code, error: cbError } = parseAuthCallback(res.url);
  if (cbError) throw new Error(cbError);
  if (!code) throw new Error('Google sign-in did not complete.');
  const ex = await supabase!.auth.exchangeCodeForSession(code);
  if (ex.error) throw ex.error;
  return true;
}

import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { setSyncErrorHandler, startSync, stopSync } from './sync';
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
  if (data.session) startSync(data.session.user.id).catch(() => {});
  supabase.auth.onAuthStateChange((event, session) => {
    useSession.setState({ session, ready: true });
    if (event === 'SIGNED_IN' && session) startSync(session.user.id).catch(() => {});
    if (event === 'SIGNED_OUT') { stopSync(); useStore.getState().reset(); }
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
export const signOut = () => supabase!.auth.signOut();
export const deleteAccount = async () => {
  const { error } = await supabase!.rpc('delete_account');
  if (error) throw error;
  await supabase!.auth.signOut();
};

import { supabase } from './supabase';
import type { SharedList } from '../types';

export type SharedResult = { ok: true; list: SharedList } | { ok: false; error: 'not_found' | 'code_required' | 'bad_code' | 'locked' | 'offline' };

export async function createShare(listId: string): Promise<string> {
  const { data, error } = await supabase!.rpc('create_share', { p_list_id: listId });
  if (error) throw Object.assign(new Error(error.message), { hint: (error as any).hint });
  return data as string;
}
export const revokeShare = (token: string) => supabase!.rpc('revoke_share', { p_token: token });

export async function fetchShared(token: string, code?: string): Promise<SharedResult> {
  if (!supabase) return { ok: false, error: 'offline' };
  const { data, error } = await supabase.rpc('get_shared', { p_token: token, p_code: code ?? null });
  if (error) return { ok: false, error: 'offline' };
  if (data?.error) return { ok: false, error: data.error };
  return { ok: true, list: { ...data, code: token } };
}

export async function fulfil(token: string, code: string | undefined, purchased: string[], declined: string[], key: string) {
  const { data, error } = await supabase!.rpc('fulfil_share', { p_token: token, p_code: code ?? null, p_purchased: purchased, p_declined: declined, p_key: key });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data as { purchased: string[]; declined: string[]; alreadyTaken: string[] };
}

export const shareLink = (token: string) => `wishlist://s?t=${token}`;

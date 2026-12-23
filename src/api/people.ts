import { supabase } from './supabase';
import { cleanHandle } from './links';
import type { PublicProfile } from '../types';

export async function getPublicProfile(handle: string): Promise<PublicProfile | null | 'offline'> {
  if (!supabase) return 'offline';
  const { data, error } = await supabase.rpc('get_public_profile', { p_handle: cleanHandle(handle) });
  if (error) return 'offline';
  return (data as PublicProfile | null) ?? null;
}

export async function handleAvailable(handle: string): Promise<boolean> {
  const { data } = await supabase!.rpc('handle_available', { p_handle: cleanHandle(handle) });
  return data === true;
}

export const reportUser = async (handle: string, reason: string) => { const { error } = await supabase!.rpc('report_user', { p_handle: cleanHandle(handle), p_reason: reason }); if (error) throw error; };
export const blockUser = async (handle: string) => { const { error } = await supabase!.rpc('block_user', { p_handle: cleanHandle(handle) }); if (error) throw error; };
export const unblockUser = async (handle: string) => { const { error } = await supabase!.rpc('unblock_user', { p_handle: cleanHandle(handle) }); if (error) throw error; };
export async function myBlocks(): Promise<{ handle: string; name: string }[]> {
  const { data } = await supabase!.rpc('my_blocks');
  return (data as { handle: string; name: string }[]) ?? [];
}

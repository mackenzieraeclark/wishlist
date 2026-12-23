import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { useStore } from '../store';
import { addressToRow, diffMaps, itemToRow, listToRow, rowToAddress, rowToItem, rowToList } from './mappers';

// Local state is a cache; the server is the source of truth. A debounced diff engine pushes changes,
// and `pull` replaces local state with what the server has. Failed pushes stay un-synced and retry.

type Snap = { lists: Record<string, string>; items: Record<string, string>; brands: string[]; profile: string };
const empty = (): Snap => ({ lists: {}, items: {}, brands: [], profile: '' });
let snap: Snap = empty();
let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let again = false;
let inflight: Promise<void> | null = null;
let unsub: (() => void) | null = null;
let channel: RealtimeChannel | null = null;

function current(): Snap {
  const s = useStore.getState();
  return {
    lists: Object.fromEntries(s.lists.map((l) => [l.id, JSON.stringify(listToRow(l))])),
    items: Object.fromEntries(s.items.map((i) => [i.id, JSON.stringify(itemToRow(i))])),
    brands: [...s.brands].sort(),
    profile: JSON.stringify([s.profile.name, s.profile.handle, s.profile.profilePublic, s.profile.address]),
  };
}

// Apple shares the user's name once, at first sign-in; applied after the first pull so it syncs up.
let pendingName = '';
export const setPendingName = (n: string) => { pendingName = n; };

export type SyncError = { where: string; message: string };
let onError: (e: SyncError) => void = () => {};
export const setSyncErrorHandler = (f: (e: SyncError) => void) => (onError = f);

function flush(): Promise<void> {
  if (!supabase || !userId) return Promise.resolve();
  if (running && inflight) { again = true; return inflight; }
  running = true;
  inflight = run().finally(() => { running = false; inflight = null; });
  return inflight;
}

async function run() {
  const sb = supabase;
  const uid = userId;
  if (!sb || !uid) return;
  try {
    do {
      again = false;
      const now = current();
      const next: Snap = { lists: { ...snap.lists }, items: { ...snap.items }, brands: snap.brands, profile: snap.profile };
      const st = useStore.getState();
      let rejected = false;
      const fail = (where: string, error: { message: string } | null) => { if (error) { onError({ where, message: error.message }); return true; } return false; };

      // profile + address
      if (now.profile !== snap.profile) {
        const p = st.profile;
        const a = await sb.from('profiles').update({ name: p.name, handle: p.handle || null, profile_public: p.profilePublic }).eq('id', uid);
        const b = await sb.from('addresses').upsert(addressToRow(p.address, uid));
        if (!fail('profile', a.error) && !fail('address', b.error)) next.profile = now.profile;
      }
      // lists first (items reference them)
      const L = diffMaps(snap.lists, now.lists);
      for (const id of L.upserts) {
        const l = st.lists.find((x) => x.id === id)!;
        const { error } = await sb.from('lists').upsert(listToRow(l));
        if (!fail('lists', error)) next.lists[id] = now.lists[id];
        else if (/3 active|plus/i.test(error!.message)) rejected = true; // server said no: adopt its state below
      }
      const I = diffMaps(snap.items, now.items);
      for (const id of I.upserts) {
        const i = st.items.find((x) => x.id === id)!;
        if (!(i.listId in next.lists)) continue; // its list has not reached the server yet
        const { error } = await sb.from('items').upsert(itemToRow(i));
        if (!fail('items', error)) next.items[id] = now.items[id];
      }
      for (const id of I.deletes) { const { error } = await sb.from('items').delete().eq('id', id); if (!fail('items', error)) delete next.items[id]; }
      for (const id of L.deletes) { const { error } = await sb.from('lists').delete().eq('id', id); if (!fail('lists', error)) delete next.lists[id]; }
      // brands
      const addB = now.brands.filter((b) => !snap.brands.includes(b));
      const delB = snap.brands.filter((b) => !now.brands.includes(b));
      let brandsOk = true;
      if (addB.length) brandsOk = !fail('brands', (await sb.from('brand_follows').upsert(addB.map((brand_id) => ({ user_id: uid, brand_id })))).error) && brandsOk;
      if (delB.length) brandsOk = !fail('brands', (await sb.from('brand_follows').delete().eq('user_id', uid).in('brand_id', delB)).error) && brandsOk;
      if (brandsOk) next.brands = now.brands;

      snap = next;
      if (rejected) { await pull(); return; }
      // new lists get their access code from the server
      if (L.upserts.length) await pullLists();
    } while (again);
  } catch (e: any) {
    onError({ where: 'sync', message: e?.message ?? 'offline' });
  }
}

const schedule = () => { if (!userId) return; if (timer) clearTimeout(timer); timer = setTimeout(() => { flush().catch(() => {}); }, 600); };

export async function pullLists() {
  if (!supabase || !userId) return;
  const { data } = await supabase.from('lists').select('*').eq('owner_id', userId);
  if (!data) return;
  const remote = data.map(rowToList);
  const byId = new Map(remote.map((l) => [l.id, l]));
  // only take server-owned fields so an in-flight local edit is not clobbered
  useStore.setState((s) => ({ lists: s.lists.map((l) => (byId.has(l.id) ? { ...l, code: byId.get(l.id)!.code, sentAt: byId.get(l.id)!.sentAt } : l)) }));
}

/** Replace local state with the server's. If the account is brand new, upload what is on the device instead. */
export async function pull() {
  if (!supabase || !userId) return;
  const [p, a, l, i, b] = await Promise.all([
    supabase.rpc('my_profile'),
    supabase.from('addresses').select('*').eq('owner_id', userId).maybeSingle(),
    supabase.from('lists').select('*').eq('owner_id', userId),
    supabase.from('items').select('*').eq('owner_id', userId),
    supabase.from('brand_follows').select('brand_id').eq('user_id', userId),
  ]);
  const err = p.error ?? l.error ?? i.error ?? b.error;
  if (err) { onError({ where: 'pull', message: err.message }); return; }
  const remoteEmpty = (l.data?.length ?? 0) === 0 && (i.data?.length ?? 0) === 0 && (b.data?.length ?? 0) === 0;
  const local = useStore.getState();
  const localHasData = local.lists.length + local.items.length + local.brands.length > 0;

  if (remoteEmpty && localHasData) {
    // first sign-in from a device that already has lists: keep them and upload
    useStore.setState((s) => ({ profile: { ...s.profile, isPremium: !!p.data?.is_plus, profilePublic: p.data?.profile_public ?? true } }));
    snap = { ...empty(), profile: '' };
    schedule();
    return;
  }
  useStore.setState((s) => ({
    lists: (l.data ?? []).map(rowToList),
    items: (i.data ?? []).map(rowToItem),
    brands: (b.data ?? []).map((x: any) => x.brand_id),
    profile: { name: p.data?.name ?? '', handle: p.data?.handle ?? '', isPremium: !!p.data?.is_plus, profilePublic: p.data?.profile_public ?? true, address: a.data ? rowToAddress(a.data) : s.profile.address },
  }));
  snap = current();
  if (pendingName && !useStore.getState().profile.name) useStore.getState().updateProfile({ name: pendingName });
  pendingName = '';
}

export async function startSync(uid: string) {
  stopSync();
  userId = uid;
  await pull();
  unsub = useStore.subscribe(schedule);
  // owner hears when a buyer marks items purchased / not purchased
  channel = supabase!.channel(`items-${uid}`).on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `owner_id=eq.${uid}` }, () => { pullItems(); }).subscribe();
}

async function pullItems() {
  if (!supabase || !userId || running) return;
  const { data } = await supabase.from('items').select('*').eq('owner_id', userId);
  if (!data) return;
  useStore.setState({ items: data.map(rowToItem) });
  snap = { ...snap, items: current().items };
}

export function stopSync() {
  if (timer) clearTimeout(timer);
  unsub?.(); unsub = null;
  if (channel) { supabase?.removeChannel(channel); channel = null; }
  userId = null; snap = empty();
}

export const syncNow = () => flush();

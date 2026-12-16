import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Item, ListKind, Profile, SharedList, WishList } from './types';
import { makeCode } from './lib/share';
import { uuid } from './api/mappers';

export const FREE_LIST_LIMIT = 3;

const uid = uuid; // UUIDs so rows can sync to Postgres unchanged

export type ItemDraft = Pick<Item, 'title' | 'brand' | 'url' | 'imageUrl' | 'price' | 'currency' | 'note'>;
type Result = { ok: true; id?: string } | { ok: false; reason: 'limit' | 'premium' | 'invalid' };

interface State {
  profile: Profile;
  lists: WishList[];
  items: Item[];
  brands: string[]; // connected brand ids
  inbox: SharedList[]; // lists other people sent to me to buy

  reset: () => void;
  updateProfile: (p: Partial<Profile>) => void;
  setPremium: (v: boolean) => void;

  activeListCount: () => number;
  createList: (name: string, kind: ListKind) => Result;
  renameList: (id: string, name: string) => void;
  setVisibility: (id: string, v: 'public' | 'private') => Result;
  archiveList: (id: string) => void;
  restoreList: (id: string) => Result;
  deleteList: (id: string) => void;
  markSent: (id: string) => void;

  addItem: (listId: string, d: ItemDraft) => Result;
  archiveItem: (id: string) => void;
  restoreItem: (id: string, listId: string) => Result;
  deleteItem: (id: string) => void;
  relistItem: (id: string) => void;
  setItemStatus: (id: string, s: Item['status']) => void;

  toggleBrand: (id: string) => void;
  receive: (s: SharedList) => void;
  resolveInbox: (code: string, bought: string[], declined: string[]) => void;
  removeInbox: (code: string) => void;
}

const initial = () => ({
  profile: {
    name: '',
    handle: '',
    isPremium: false,
    address: { name: '', line1: '', line2: '', city: '', region: '', postal: '', country: 'US', phone: '' },
  } as Profile,
  lists: [] as WishList[],
  items: [] as Item[],
  brands: [] as string[],
  inbox: [] as SharedList[],
});

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initial(),

      reset: () => set({ ...initial() }),
      updateProfile: (p) => set((s) => ({ profile: { ...s.profile, ...p } })),
      setPremium: (v) =>
        set((s) => ({
          profile: { ...s.profile, isPremium: v },
          // lapsing premium makes private lists public again rather than hiding them
          lists: v ? s.lists : s.lists.map((l) => ({ ...l, visibility: 'public' as const })),
        })),

      activeListCount: () => get().lists.filter((l) => !l.archived).length,

      createList: (name, kind) => {
        if (!name.trim()) return { ok: false, reason: 'invalid' };
        if (!get().profile.isPremium && get().activeListCount() >= FREE_LIST_LIMIT) return { ok: false, reason: 'limit' };
        const id = uid();
        set((s) => ({
          lists: [...s.lists, { id, name: name.trim(), kind, visibility: 'public', code: makeCode(), archived: false, sentAt: null, createdAt: Date.now() }],
        }));
        return { ok: true, id };
      },
      renameList: (id, name) => set((s) => ({ lists: s.lists.map((l) => (l.id === id && name.trim() ? { ...l, name: name.trim() } : l)) })),
      setVisibility: (id, v) => {
        if (v === 'private' && !get().profile.isPremium) return { ok: false, reason: 'premium' };
        set((s) => ({ lists: s.lists.map((l) => (l.id === id ? { ...l, visibility: v } : l)) }));
        return { ok: true };
      },
      archiveList: (id) => set((s) => ({ lists: s.lists.map((l) => (l.id === id ? { ...l, archived: true } : l)) })),
      restoreList: (id) => {
        if (!get().profile.isPremium && get().activeListCount() >= FREE_LIST_LIMIT) return { ok: false, reason: 'limit' };
        set((s) => ({ lists: s.lists.map((l) => (l.id === id ? { ...l, archived: false } : l)) }));
        return { ok: true };
      },
      deleteList: (id) => set((s) => ({ lists: s.lists.filter((l) => l.id !== id), items: s.items.filter((i) => i.listId !== id) })),
      markSent: (id) => set((s) => ({ lists: s.lists.map((l) => (l.id === id ? { ...l, sentAt: l.sentAt ?? Date.now() } : l)) })),

      addItem: (listId, d) => {
        if (!get().lists.some((l) => l.id === listId && !l.archived) || !d.title.trim()) return { ok: false, reason: 'invalid' };
        const id = uid();
        set((s) => ({ items: [{ ...d, title: d.title.trim(), id, listId, status: 'wanted', archived: false, addedAt: Date.now() }, ...s.items] }));
        return { ok: true, id };
      },
      // Archived items are unlimited on every tier.
      archiveItem: (id) => set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, archived: true } : i)) })),
      restoreItem: (id, listId) => {
        if (!get().lists.some((l) => l.id === listId && !l.archived)) return { ok: false, reason: 'invalid' };
        set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, archived: false, listId, status: 'wanted' } : i)) }));
        return { ok: true };
      },
      deleteItem: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
      relistItem: (id) => set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, status: 'wanted' } : i)) })),
      setItemStatus: (id, status) => set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, status } : i)) })),

      toggleBrand: (id) => set((s) => ({ brands: s.brands.includes(id) ? s.brands.filter((b) => b !== id) : [...s.brands, id] })),

      receive: (sh) => set((s) => ({ inbox: s.inbox.some((x) => x.code === sh.code) ? s.inbox.map((x) => (x.code === sh.code ? sh : x)) : [sh, ...s.inbox] })),
      // Applies a purchaser's decisions. With a backend this arrives via sync; on-device it is applied directly.
      resolveInbox: (code, bought, declined) =>
        set((s) => {
          const list = s.lists.find((l) => l.code === code);
          if (!list) return s;
          return {
            items: s.items.map((i) =>
              i.listId !== list.id ? i : bought.includes(i.id) ? { ...i, status: 'purchased' } : declined.includes(i.id) ? { ...i, status: 'declined' } : i,
            ),
          };
        }),
      removeInbox: (code) => set((s) => ({ inbox: s.inbox.filter((x) => x.code !== code) })),
    }),
    { name: 'wishlist-v2', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export const money = (n: number | null, cur = 'USD') =>
  n == null ? '' : new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD' }).format(n);

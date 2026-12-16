import type { SharedList } from '../types';

// Until a backend exists, a shared list travels inside the link itself.
// Swap encode/decode for "POST /lists/:id/share" + "GET /s/:code" and nothing else changes.
export const encodeShare = (s: SharedList) => encodeURIComponent(JSON.stringify(s));

export function decodeShare(d: string | undefined): SharedList | null {
  if (!d) return null;
  try {
    const s = JSON.parse(decodeURIComponent(d));
    return s && Array.isArray(s.items) && s.code ? (s as SharedList) : null;
  } catch {
    return null;
  }
}

export const makeCode = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes
  let out = '';
  for (let i = 0; i < 6; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
};

export const shareUrl = (s: SharedList) => `wishlist://s?d=${encodeShare(s)}`;

import type { Item, Profile, WishList } from '../types';
export function buildShared(list: WishList, items: Item[], profile: Profile): SharedList {
  return {
    code: list.code,
    listName: list.name,
    ownerName: profile.name || 'A friend',
    ownerHandle: profile.handle,
    ships: { ...profile.address },
    items: items
      .filter((i) => i.listId === list.id && !i.archived && i.status !== 'purchased')
      .map(({ id, title, brand, url, imageUrl, price, currency, note }) => ({ id, title, brand, url, imageUrl, price, currency, note })),
  };
}

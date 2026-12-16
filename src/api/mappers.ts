// Pure row <-> app-model mapping (no React Native imports, so it is unit-testable in node).
import type { Address, Item, WishList } from '../types';

export const listToRow = (l: WishList) => ({
  id: l.id, name: l.name, kind: l.kind, visibility: l.visibility, archived: l.archived,
  created_at: new Date(l.createdAt).toISOString(),
  // access_code and sent_at are server-owned: never sent from the client
});
export const rowToList = (r: any): WishList => ({
  id: r.id, name: r.name, kind: r.kind, visibility: r.visibility, code: r.access_code ?? '', archived: r.archived,
  sentAt: r.sent_at ? Date.parse(r.sent_at) : null, createdAt: Date.parse(r.created_at),
});

export const itemToRow = (i: Item) => ({
  id: i.id, list_id: i.listId, title: i.title, brand: i.brand, url: i.url, image_url: i.imageUrl,
  price: i.price, currency: i.currency || 'USD', note: i.note, status: i.status, archived: i.archived,
  added_at: new Date(i.addedAt).toISOString(),
});
export const rowToItem = (r: any): Item => ({
  id: r.id, listId: r.list_id, title: r.title, brand: r.brand, url: r.url, imageUrl: r.image_url,
  price: r.price == null ? null : Number(r.price), currency: r.currency, note: r.note, status: r.status,
  archived: r.archived, addedAt: Date.parse(r.added_at),
});

export const addressToRow = (a: Address, ownerId: string) => ({ owner_id: ownerId, ...a });
export const rowToAddress = (r: any): Address => ({
  name: r.name ?? '', line1: r.line1 ?? '', line2: r.line2 ?? '', city: r.city ?? '',
  region: r.region ?? '', postal: r.postal ?? '', country: r.country ?? 'US', phone: r.phone ?? '',
});

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => uuidRe.test(s);
export function uuid(): string {
  const h = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += h[8 + Math.floor(Math.random() * 4)];
    else out += h[Math.floor(Math.random() * 16)];
  }
  return out;
}

/** What changed between two id->json maps. */
export function diffMaps(prev: Record<string, string>, next: Record<string, string>) {
  const upserts = Object.keys(next).filter((k) => prev[k] !== next[k]);
  const deletes = Object.keys(prev).filter((k) => !(k in next));
  return { upserts, deletes };
}

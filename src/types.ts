export type ItemStatus = 'wanted' | 'purchased' | 'declined';

export interface Item {
  id: string;
  title: string;
  brand: string;
  url: string;
  imageUrl: string | null;
  price: number | null;
  currency: string;
  note: string; // size, colour, etc.
  status: ItemStatus;
  archived: boolean;
  listId: string; // list it belongs to / was archived from
  addedAt: number;
}

export type ListKind = 'general' | 'birthday' | 'holiday' | 'wedding' | 'baby';
export type Visibility = 'public' | 'private';

export interface WishList {
  id: string;
  name: string;
  kind: ListKind;
  visibility: Visibility;
  code: string; // access code for private lists
  archived: boolean;
  sentAt: number | null; // set once shared for fulfilment
  createdAt: number;
}

export interface Address {
  name: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postal: string;
  country: string;
  phone: string;
}

export interface Profile {
  name: string;
  handle: string;
  address: Address;
  isPremium: boolean;
  profilePublic: boolean;
}

export interface Brand {
  id: string;
  name: string;
  domain: string;
  category: string;
}

export interface Product {
  id: string;
  brandId: string;
  title: string;
  price: number;
  url: string;
}

/** Snapshot of a list that is sent to a purchaser. */
export interface SharedList {
  code: string;
  listName: string;
  ownerName: string;
  ownerHandle: string;
  ships: { name: string; line1: string; line2: string; city: string; region: string; postal: string; country: string; phone: string };
  items: Pick<Item, 'id' | 'title' | 'brand' | 'url' | 'imageUrl' | 'price' | 'currency' | 'note'>[];
}

export interface PublicProfile {
  name: string;
  avatar?: string | null;
  handle: string;
  brands: string[];
  lists: { id: string; name: string; kind: ListKind; items: Pick<Item, 'id' | 'title' | 'brand' | 'url' | 'imageUrl' | 'price' | 'currency' | 'note'>[] }[];
}

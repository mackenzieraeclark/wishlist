import { supabase } from './supabase';
import { cleanHandle } from './links';

const rpc = async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  if (!supabase) throw new Error('Sign in to use this.');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(friendly(error.message));
  return data as T;
};
// Server messages are written for people; strip the technical prefixes only.
const friendly = (m: string) => (/no such user/.test(m) ? 'We could not find anyone with that handle.' : m.replace(/^.*?:\s*/, (x) => (x.length < 12 ? '' : x)));

export type Person = { id: string; name: string; handle: string };
export type Connections = { friends: Person[]; incoming: Person[]; outgoing: Person[] };
export const myConnections = () => rpc<Connections>('my_connections');
export const requestConnection = (handle: string) => rpc<'sent' | 'connected'>('request_connection', { p_handle: cleanHandle(handle) });
export const respondConnection = (id: string, accept: boolean) => rpc<void>('respond_connection', { p_requester: id, p_accept: accept });
export const removeConnection = (id: string) => rpc<void>('remove_connection', { p_other: id });

export type MyProfile = { name: string; handle: string; is_plus: boolean; profile_public: boolean; avatar_public: boolean; has_avatar: boolean };
export const fetchMyProfile = () => rpc<MyProfile>('my_profile');
export const setAvatar = (base64: string) => rpc<void>('set_avatar', { p_base64: base64 });
export const clearAvatar = () => rpc<void>('clear_avatar');
export const setAvatarPublic = async (on: boolean) => {
  if (!supabase) throw new Error('Sign in to use this.');
  const { error } = await supabase.from('profiles').update({ avatar_public: on }).not('id', 'is', null);
  if (error) throw new Error(error.message);
};

const avatarCache = new Map<string, string | null>();
/** Photos the viewer is allowed to see, by user id. Missing means "show initials". */
export async function getAvatars(ids: string[]): Promise<Record<string, string>> {
  const need = ids.filter((i) => !avatarCache.has(i));
  if (need.length && supabase) {
    try {
      const rows = await rpc<{ id: string; uri: string }[]>('get_avatars', { p_ids: need.slice(0, 100) });
      for (const i of need) avatarCache.set(i, null);
      for (const r of rows ?? []) avatarCache.set(r.id, r.uri);
    } catch { /* initials are fine */ }
  }
  const out: Record<string, string> = {};
  for (const i of ids) { const u = avatarCache.get(i); if (u) out[i] = u; }
  return out;
}
export const forgetAvatar = (id: string) => avatarCache.delete(id);

// ---------------- groups ----------------
export type GroupKind = 'shared' | 'registry' | 'family' | 'secret_santa' | 'white_elephant';
export const KINDS: { kind: GroupKind; title: string; blurb: string }[] = [
  { kind: 'shared', title: 'Shared list', blurb: 'Roommates or a household: one list, split the cost.' },
  { kind: 'registry', title: 'Registry', blurb: 'A shower or wedding: you build the list, guests buy from it.' },
  { kind: 'family', title: 'Family', blurb: 'Everyone adds their own wishes. Gifts stay a surprise.' },
  { kind: 'secret_santa', title: 'Secret Santa', blurb: 'Draw names. You only see your person\u2019s wishes.' },
  { kind: 'white_elephant', title: 'White elephant', blurb: 'Everyone adds ideas to one pool for the swap.' },
];
export const kindTitle = (k: GroupKind) => KINDS.find((x) => x.kind === k)?.title ?? k;

export type GroupSummary = { id: string; name: string; kind: GroupKind; archived: boolean; eventDate: string | null; isOwner: boolean; memberCount: number };
export type GroupItem = { id: string; title: string; brand: string; url: string; imageUrl: string | null; price: number | null; currency: string; note: string; wishFor: string | null; addedBy: string | null; status: 'wanted' | 'purchased'; purchasedBy: string | null; paid: number | null };
export type GroupView = {
  id: string; name: string; kind: GroupKind; splitCosts: boolean; hidePurchases: boolean; budget: number | null; currency: string; eventDate: string | null;
  archived: boolean; isOwner: boolean; me: string;
  members: (Person & { role: 'owner' | 'member' })[]; items: GroupItem[];
  split: { total: number; perPerson: number; balances: { userId: string; paid: number; net: number }[] } | null;
  santa: { drawn: boolean; giftee: Person | null } | null;
};
export type InvitePreview = { groupName: string; kind: GroupKind; ownerName: string; memberCount: number; full: boolean };

export const myGroups = () => rpc<GroupSummary[]>('my_groups');
export const getGroup = (id: string) => rpc<GroupView>('get_group', { p_id: id });
export const createGroup = (name: string, kind: GroupKind, budget: number | null = null) => rpc<string>('create_group', { p_name: name, p_kind: kind, p_budget: budget, p_event_date: null });
export const updateGroup = (g: GroupView, patch: { name?: string; archived?: boolean }) => rpc<void>('update_group', { p_id: g.id, p_name: patch.name ?? g.name, p_budget: g.budget, p_event_date: g.eventDate, p_archived: patch.archived ?? g.archived });
export const deleteGroup = (id: string) => rpc<void>('delete_group', { p_id: id });
export const addGroupItem = (group: string, i: { title: string; brand: string; url: string; imageUrl: string | null; price: number | null; currency: string; note: string }, forUser: string | null) =>
  rpc<string>('add_group_item', { p_group: group, p_title: i.title, p_brand: i.brand, p_url: i.url, p_image_url: i.imageUrl, p_price: i.price, p_currency: i.currency, p_note: i.note, p_for: forUser });
export const removeGroupItem = (id: string) => rpc<void>('remove_group_item', { p_item: id });
export const setBought = (id: string, bought: boolean, paid?: number | null) => rpc<void>('set_group_item_bought', { p_item: id, p_bought: bought, p_paid: paid ?? null });
export const createInvite = (group: string) => rpc<string>('create_group_invite', { p_group: group, p_max_uses: 25 });
export const revokeInvites = (group: string) => rpc<void>('revoke_group_invites', { p_group: group });
export const previewInvite = async (token: string): Promise<InvitePreview | null> => (supabase ? (await supabase.rpc('preview_group_invite', { p_token: token })).data ?? null : null);
export const joinGroup = (token: string) => rpc<string>('join_group', { p_token: token });
export const addMember = (group: string, user: string) => rpc<void>('add_group_member', { p_group: group, p_user: user });
export const leaveGroup = (group: string) => rpc<void>('leave_group', { p_group: group });
export const removeMember = (group: string, user: string) => rpc<void>('remove_group_member', { p_group: group, p_user: user });
export const drawSecretSanta = (group: string) => rpc<void>('draw_secret_santa', { p_group: group });

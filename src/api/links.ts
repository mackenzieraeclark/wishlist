// Pure link helpers (no React Native imports, so unit-testable in node).
const webBase = () => (process.env.EXPO_PUBLIC_WEB_URL ?? '').trim().replace(/\/+$/, '');

export const shareLink = (token: string) => (webBase() ? `${webBase()}/s/${token}` : `wishlist://s?t=${token}`);
export const profileLink = (handle: string) => (webBase() ? `${webBase()}/u/${encodeURIComponent(handle)}` : `wishlist://u/${encodeURIComponent(handle)}`);

/** Only open web links. Item URLs come from other people's lists. */
export const isHttpUrl = (u: unknown): u is string => {
  if (typeof u !== 'string') return false;
  try { const p = new URL(u).protocol; return p === 'https:' || p === 'http:'; } catch { return false; }
};

export const cleanHandle = (s: string) => s.trim().replace(/^@+/, '').toLowerCase();
export const validHandle = (s: string) => /^[a-z0-9_.]{3,30}$/.test(s);

export const groupLink = (token: string) => (webBase() ? `${webBase()}/g/${token}` : `wishlist://g?t=${token}`);

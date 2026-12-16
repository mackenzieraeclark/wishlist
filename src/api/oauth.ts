// Pure helpers (no React Native imports) so they can be unit-tested in node.

/** Pull the PKCE code (or an error) out of an OAuth redirect URL, whether it is in ?query or #fragment. */
export function parseAuthCallback(url: string): { code?: string; error?: string } {
  const out: { code?: string; error?: string } = {};
  const grab = (s: string) => {
    const p = new URLSearchParams(s);
    const code = p.get('code');
    const error = p.get('error_description') ?? p.get('error');
    if (code && !out.code) out.code = code;
    if (error && !out.error) out.error = error;
  };
  const hash = url.indexOf('#');
  const q = url.indexOf('?');
  if (q >= 0) grab(url.slice(q + 1, hash >= 0 && hash > q ? hash : undefined));
  if (hash >= 0) grab(url.slice(hash + 1));
  return out;
}

/** Apple only returns the name on the very first sign-in, so format it once and hold on to it. */
export function appleFullName(n: { givenName?: string | null; familyName?: string | null } | null | undefined): string {
  return [n?.givenName, n?.familyName].filter(Boolean).join(' ').trim();
}

import { fetchLinkPreview, normalizeUrl, type LinkPreview } from '../lib/linkPreview';
import { supabase } from './supabase';

export type Preview = LinkPreview & { url: string };
const proxy = () => (process.env.EXPO_PUBLIC_LINK_PROXY ?? '').trim().replace(/\/+$/, '');

const MESSAGES: Record<string, string> = {
  invalid_url: 'That does not look like a link.',
  blocked: 'That link cannot be previewed.',
  rate_limited: 'Too many lookups for now. Try again in a bit, or fill in the details yourself.',
  http_error: 'The site would not let us read that page.',
  not_html: 'That link is not a web page.',
  timeout: 'The site took too long.',
  too_many_redirects: 'That link redirects too many times.',
  network: 'We could not reach that site.',
  unauthorized: 'Sign in to preview links from this device.',
};
const friendly = (code: string) => MESSAGES[code] ?? 'Could not load that link.';

async function viaProxy(url: string): Promise<Preview> {
  const res = await fetch(`${proxy()}/preview?url=${encodeURIComponent(url)}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(friendly(body?.error));
  return body as Preview;
}

/** Server-side lookup (signed-in users). Returns null when there is no account to authorize it. */
async function viaFunction(url: string): Promise<Preview | null> {
  if (!supabase) return null;
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return null;
  const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
  if (error) {
    let code = '';
    try { code = (await (error as any).context?.json?.())?.error ?? ''; } catch { /* not json */ }
    throw new Error(friendly(code));
  }
  return data as Preview;
}

/**
 * 1. Browser preview: the local proxy.
 * 2. Phone: read the page directly. If that fails or comes back empty (many shops block apps), ask the server.
 */
export async function getPreview(raw: string): Promise<Preview> {
  const url = normalizeUrl(raw);
  if (!url) throw new Error(friendly('invalid_url'));
  if (proxy()) return viaProxy(url);

  let direct: Preview | null = null;
  let directErr: unknown = null;
  try { direct = await fetchLinkPreview(url); } catch (e) { directErr = e; }
  if (direct && (direct.title || direct.imageUrl)) return direct;

  try {
    const remote = await viaFunction(url);
    if (remote && (remote.title || remote.imageUrl)) return remote;
  } catch (e) {
    if (directErr || !direct) throw e;
  }
  if (direct) return direct;
  const msg = (directErr as any)?.name === 'AbortError' ? friendly('timeout') : (directErr as any)?.message;
  const browserBlocked = /failed to fetch|network request failed|load failed/i.test(String(msg));
  throw new Error(browserBlocked ? 'This site cannot be read from here. Sign in so we can look it up for you, or fill in the details yourself.' : msg || friendly('network'));
}

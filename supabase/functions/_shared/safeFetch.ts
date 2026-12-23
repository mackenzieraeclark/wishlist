// Fetches a web page on a user's behalf without letting them aim us at internal systems.
// Each hop (including every redirect) is validated; size, time and content type are capped.
import { isBlockedHostname, isIpLiteral, isPrivateIp } from './ssrf.ts';

export type PreviewErrorCode = 'invalid_url' | 'blocked' | 'http_error' | 'not_html' | 'too_many_redirects' | 'timeout' | 'network' | 'too_large';
export class PreviewError extends Error {
  code: PreviewErrorCode;
  constructor(code: PreviewErrorCode, message?: string) { super(message ?? code); this.code = code; }
}

export interface Deps {
  fetch: (url: string, init: any) => Promise<Response>;
  /** Resolve a hostname to all of its IPv4/IPv6 addresses. Throw if it does not resolve. */
  resolve: (host: string) => Promise<string[]>;
}
export interface Opts { maxBytes?: number; timeoutMs?: number; maxRedirects?: number; userAgent?: string }

const UA = 'Mozilla/5.0 (compatible; WishListBot/1.0; +link-preview)';

export async function assertPublicUrl(raw: string, deps: Pick<Deps, 'resolve'>): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new PreviewError('invalid_url'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new PreviewError('invalid_url', 'only http(s)');
  if (u.username || u.password) throw new PreviewError('blocked', 'credentials in url');
  if (u.port && u.port !== '80' && u.port !== '443') throw new PreviewError('blocked', 'port');
  const host = u.hostname;                       // WHATWG parsing already normalizes 2130706433, 0x7f.1, etc. to dotted form
  if (isBlockedHostname(host)) throw new PreviewError('blocked', 'host');
  if (!isIpLiteral(host)) {
    let ips: string[];
    try { ips = await deps.resolve(host); } catch { throw new PreviewError('network', 'dns'); }
    if (!ips.length) throw new PreviewError('network', 'dns');
    if (ips.some(isPrivateIp)) throw new PreviewError('blocked', 'resolves to a private address');
  }
  return u;
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > maxBytes * 4) throw new PreviewError('too_large');
  if (!res.body) return (await res.text()).slice(0, maxBytes);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.byteLength;
  }
  try { await reader.cancel(); } catch { /* already closed */ }
  const all = new Uint8Array(Math.min(total, maxBytes));
  let off = 0;
  for (const c of chunks) { const take = Math.min(c.byteLength, all.byteLength - off); all.set(c.subarray(0, take), off); off += take; if (off >= all.byteLength) break; }
  return new TextDecoder('utf-8', { fatal: false }).decode(all);
}

export async function safeFetchHtml(rawUrl: string, deps: Deps, opts: Opts = {}): Promise<{ url: string; html: string }> {
  const maxBytes = opts.maxBytes ?? 1_500_000;
  const maxRedirects = opts.maxRedirects ?? 4;
  const deadline = Date.now() + (opts.timeoutMs ?? 10_000);
  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const u = await assertPublicUrl(current, deps);
    const left = deadline - Date.now();
    if (left <= 0) throw new PreviewError('timeout');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), left);
    try {
      const res = await deps.fetch(u.toString(), {
        redirect: 'manual', signal: ctrl.signal,
        headers: { 'User-Agent': opts.userAgent ?? UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        try { await res.body?.cancel(); } catch { /* ignore */ }
        if (!loc) throw new PreviewError('http_error', `redirect ${res.status} without location`);
        current = new URL(loc, u).toString();
        continue;
      }
      if (!res.ok) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new PreviewError('http_error', String(res.status)); }
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!type.includes('text/html') && !type.includes('application/xhtml')) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new PreviewError('not_html'); }
      return { url: u.toString(), html: await readCapped(res, maxBytes) };
    } catch (e: any) {
      if (e instanceof PreviewError) throw e;
      if (e?.name === 'AbortError') throw new PreviewError('timeout');
      throw new PreviewError('network', String(e?.message ?? e));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new PreviewError('too_many_redirects');
}

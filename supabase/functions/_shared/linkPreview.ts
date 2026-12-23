// Pulls title, image and price out of a product page so a pasted URL becomes a wishlist item.
export interface LinkPreview {
  title: string | null;
  imageUrl: string | null;
  price: number | null;
  currency: string | null;
  brand: string | null;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();

// An attribute value ends at the SAME quote that opened it, so content="Men's Hoody" keeps its apostrophe,
// and a ">" inside a quoted value does not end the tag early.
const ATTR = `(?:"([^"]*)"|'([^']*)')`;
const META_TAG = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;

function attrOf(tag: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*${ATTR}`, 'i').exec(tag);
  return m ? (m[1] ?? m[2] ?? '') : null;
}

function metaContent(html: string, keys: string[]): string | null {
  const tags = [...html.matchAll(META_TAG)].map((m) => m[0]);
  for (const key of keys) {
    for (const tag of tags) {
      const id = attrOf(tag, 'property') ?? attrOf(tag, 'name') ?? attrOf(tag, 'itemprop');
      if (id && id.toLowerCase() === key.toLowerCase()) {
        const v = attrOf(tag, 'content');
        if (v) return decode(v);
      }
    }
  }
  return null;
}

export function parsePrice(raw: unknown): number | null {
  if (typeof raw === 'number') return isFinite(raw) && raw >= 0 ? raw : null;
  if (typeof raw !== 'string') return null;
  let s = raw.replace(/[^\d.,]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) {
    // 1.234,56 (EU) or 12,50
    s = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else {
    s = s.replace(/,/g, '');
  }
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

function* walk(node: any): Generator<any> {
  if (Array.isArray(node)) for (const n of node) yield* walk(n);
  else if (node && typeof node === 'object') {
    yield node;
    for (const v of Object.values(node)) if (typeof v === 'object') yield* walk(v);
  }
}

function fromJsonLd(html: string) {
  const out = { title: null as string | null, imageUrl: null as string | null, price: null as number | null, currency: null as string | null, brand: null as string | null };
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let data: any;
    try {
      data = JSON.parse(m[1]);
    } catch {
      continue;
    }
    for (const node of walk(data)) {
      const t = node['@type'];
      const isProduct = t === 'Product' || (Array.isArray(t) && t.includes('Product'));
      if (!isProduct) continue;
      out.title ??= typeof node.name === 'string' ? node.name : null;
      const img = Array.isArray(node.image) ? node.image[0] : node.image;
      out.imageUrl ??= typeof img === 'string' ? img : typeof img?.url === 'string' ? img.url : null;
      const b = node.brand;
      out.brand ??= typeof b === 'string' ? b : typeof b?.name === 'string' ? b.name : null;
      for (const o of walk(node.offers)) {
        const p = parsePrice(o.price ?? o.lowPrice);
        if (p != null && out.price == null) {
          out.price = p;
          out.currency = typeof o.priceCurrency === 'string' ? o.priceCurrency : null;
        }
      }
    }
  }
  return out;
}

export function parseProductHtml(html: string, pageUrl: string): LinkPreview {
  const ld = fromJsonLd(html);
  const title =
    ld.title ??
    metaContent(html, ['og:title', 'twitter:title']) ??
    (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ? decode(/<title[^>]*>([^<]*)<\/title>/i.exec(html)![1]) : null);

  let imageUrl = ld.imageUrl ?? metaContent(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'image']);
  if (imageUrl) {
    try {
      imageUrl = new URL(decode(imageUrl), pageUrl).toString();
    } catch {
      imageUrl = null;
    }
  }

  const price =
    ld.price ??
    parsePrice(metaContent(html, ['product:price:amount', 'og:price:amount', 'twitter:data1', 'price']));
  const currency =
    ld.currency ?? metaContent(html, ['product:price:currency', 'og:price:currency', 'priceCurrency']);
  const brand = ld.brand ?? metaContent(html, ['product:brand', 'og:site_name']);
  return { title, imageUrl, price, currency, brand };
}

export function normalizeUrl(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function fetchLinkPreview(rawUrl: string): Promise<LinkPreview & { url: string }> {
  const url = normalizeUrl(rawUrl);
  if (!url) throw new Error('That does not look like a link.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WishListBot/1.0)', Accept: 'text/html' },
    });
    if (!res.ok) throw new Error(`The site returned ${res.status}.`);
    const html = (await res.text()).slice(0, 1_500_000);
    return { url, ...parseProductHtml(html, res.url || url) };
  } finally {
    clearTimeout(timer);
  }
}

export function hostBrand(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    const root = h.split('.').slice(-2, -1)[0] ?? h;
    return root.charAt(0).toUpperCase() + root.slice(1);
  } catch {
    return '';
  }
}

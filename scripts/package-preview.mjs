// Packages the Expo web export so it runs from ANY hosted path (e.g. a published page), not just a site root.
//  - absolute "/_expo/..." and "/assets/..." URLs become relative, resolved against a fixed <base>
//  - the router is told the app lives at "/" (it reads the page path, which would otherwise be the host's path)
// Usage: node scripts/package-preview.mjs <exported-dir>
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: package-preview.mjs <dir>'); process.exit(1); }

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
let changed = 0;
for (const f of walk(dir)) {
  if (!/\.(js|css|html)$/.test(f)) continue;
  const before = readFileSync(f, 'utf8');
  const after = before
    .replace(/(["'(])\/(_expo\/|assets\/)/g, '$1$2');       // "/_expo/x" -> "_expo/x", url(/assets/x) -> url(assets/x)
  if (after !== before) { writeFileSync(f, after); changed++; }
}

const indexPath = join(dir, 'index.html');
let html = readFileSync(indexPath, 'utf8');
const boot = `<script>
(function () {
  // Pin relative URLs to where this page really lives, then present "/" to the router.
  var here = location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
  var base = document.createElement('base'); base.href = here; document.head.insertBefore(base, document.head.firstChild);
  try { history.replaceState(null, '', '/' + location.hash); } catch (e) { /* path locked: router will show its start screen if it can */ }
})();
</script>`;
html = html.replace(/<head>/i, '<head>\n' + boot);
html = html.replace(/<title>[^<]*<\/title>/i, (t) => t + '\n<meta name="claude:search" content="WishList, a clean black-and-white mobile app prototype for saving products from favorite brands into wishlists and sharing them so someone else can buy exactly what you want. Browse brands, add items by link, keep up to three lists, and archive items. Also known as a gift registry, Pinterest-style boards for shopping.">');
writeFileSync(indexPath, html);
console.log(`rewrote ${changed} files; ${walk(dir).length} total`);

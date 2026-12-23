// Packages the Expo web export so it runs from ANY hosted path (e.g. a published page), not just a site root.
//  - absolute "/_expo/..." and "/assets/..." URLs become relative, resolved against a fixed <base>
//  - the chunk loader is pointed at the page's real folder
//  - the router is told the app lives at "/" (it reads the page path, which would otherwise be the host's path)
// Usage: node scripts/package-preview.mjs <exported-dir>
import { readdirSync, readFileSync, writeFileSync, statSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: package-preview.mjs <dir>'); process.exit(1); }

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// Square brackets in file names ("[id]-hash.js") are awkward in URLs; rename those chunks and their references.
// (Only the chunk URLs, never the route keys like "./u/[handle].tsx", which the router matches on.)
for (const f of walk(dir)) {
  const name = f.split('/').pop();
  if (/^\[[^\]]+\]-[0-9a-f]+\.js$/.test(name)) renameSync(f, f.replace(name, name.replace(/^\[([^\]]+)\]/, '_$1_')));
}
// Only the Ionicons font is used; drop the other icon fonts (about 6 MB).
for (const f of walk(dir)) if (/\.ttf$/.test(f) && !/Ionicons/.test(f)) rmSync(f);

let changed = 0;
for (const f of walk(dir)) {
  if (!/\.(js|css|html)$/.test(f)) continue;
  const before = readFileSync(f, 'utf8');
  const after = before
    .replace(/(["'(])\/(_expo\/|assets\/)/g, '$1$2')       // "/_expo/x" -> "_expo/x", url(/assets/x) -> url(assets/x)
    // Expo's production chunk loader resolves against origin + pathname; make it use the page's real folder instead
    .replace(/(_expo\/static\/js\/web\/)\[([^\]]+)\]-/g, '$1_$2_-')
    .replace(/url:location\.origin\+location\.pathname/g, 'url:(window.__WL_BASE__||location.origin+location.pathname)');
  if (after !== before) { writeFileSync(f, after); changed++; }
}

// Some hosts reserve names that start with "_" ("_expo/", "_layout-hash.js"): drop the leading underscores.
const web = join(dir, '_expo/static/js/web');
for (const f of readdirSync(web)) if (f.startsWith('_')) renameSync(join(web, f), join(web, f.replace(/^_+/, (u) => 'u'.repeat(u.length))));
renameSync(join(dir, '_expo'), join(dir, 'expo'));
for (const f of walk(dir)) {
  if (!/\.(js|html)$/.test(f)) continue;
  const before = readFileSync(f, 'utf8');
  const after = before.replace(/_expo\/static\/js\/web\/(_*)/g, (_m, u) => 'expo/static/js/web/' + 'u'.repeat(u.length));
  if (after !== before) writeFileSync(f, after);
}

const indexPath = join(dir, 'index.html');
let html = readFileSync(indexPath, 'utf8');
const boot = `<script>
(function () {
  // Pin relative URLs to where this page really lives, then present "/" to the router.
  var here = location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
  window.__WL_BASE__ = here;
  var base = document.createElement('base'); base.href = here; document.head.insertBefore(base, document.head.firstChild);
  try { history.replaceState(null, '', '/' + location.hash); } catch (e) { /* path locked: router will show its start screen if it can */ }
})();
</script>`;
html = html.replace(/<head>/i, '<head>\n' + boot);
html = html.replace(/<title>[^<]*<\/title>/i, (t) => t + '\n<meta name="claude:search" content="WishList, a clean black-and-white mobile app prototype for saving products from favorite brands into wishlists and sharing them so someone else can buy exactly what you want. Browse brands, add items by link, keep up to three lists, and archive items. Also known as a gift registry, Pinterest-style boards for shopping.">');
writeFileSync(indexPath, html);
console.log(`rewrote ${changed} files; ${walk(dir).length} total`);

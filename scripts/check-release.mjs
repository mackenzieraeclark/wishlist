// Lists everything still to fill in before a store submission. Exit code 1 while anything is left.
// Usage: npm run check:release
import { readFileSync, existsSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname;
const read = (p) => (existsSync(root + p) ? readFileSync(root + p, 'utf8') : null);
const problems = [];
const need = (cond, msg) => { if (!cond) problems.push(msg); };

for (const f of ['web/privacy.html', 'web/terms.html', 'web/delete-account.html']) {
  const t = read(f) ?? '';
  const left = [...new Set(t.match(/\[\[[^\]]+\]\]/g) ?? [])];
  need(!left.length, `${f}: fill in ${left.join(', ')}, then have a lawyer read it`);
}
need(!/YOUR-/.test(read('web/config.js') ?? 'YOUR-'), 'web/config.js: set supabaseUrl and supabaseAnonKey (and store URLs once live)');
need(!/REPLACE|TEAMID/.test(read('web/.well-known/apple-app-site-association') ?? 'REPLACE'), 'web/.well-known/apple-app-site-association: put your Apple Team ID in place of TEAMID');
need(!/REPLACE/.test(read('web/.well-known/assetlinks.json') ?? 'REPLACE'), 'web/.well-known/assetlinks.json: put your Android release-key SHA-256 fingerprint');
need(!/REPLACE/.test(read('eas.json') ?? 'REPLACE'), 'eas.json: set submit.production.ios.ascAppId (App Store Connect > App Information > Apple ID)');
for (const [f, label] of [['assets/icon.png', 'app icon'], ['assets/adaptive-icon.png', 'Android icon'], ['assets/splash-icon.png', 'splash image']]) need(existsSync(root + f), `${f} (${label}) is missing; run node scripts/gen-assets.mjs`);
const icon = existsSync(root + 'assets/icon.png') ? readFileSync(root + 'assets/icon.png') : null;
if (icon) {
  need(icon.readUInt32BE(16) === 1024 && icon.readUInt32BE(20) === 1024, 'assets/icon.png must be exactly 1024x1024');
  need(icon[25] !== 6 && icon[25] !== 4, 'assets/icon.png must have no transparency (App Store rejects it)');
}
need(/ITSAppUsesNonExemptEncryption/.test(read('app.json') ?? ''), 'app.json: ITSAppUsesNonExemptEncryption missing');
need(!/YOUR-APP-ID|REPLACE/.test(read('docs/store/review-notes.md') ?? ''), 'docs/store/review-notes.md: fill in the review account email and password');

if (problems.length) { console.log('Not ready yet:\n' + problems.map((p) => ' - ' + p).join('\n')); process.exit(1); }
console.log('All release placeholders are filled in.');

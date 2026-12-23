// Regenerates web/brands.js from the app catalog. Run: npm run gen:web-brands
import { writeFileSync } from 'node:fs';
import { BRANDS } from '../src/lib/catalog.ts';
const map = Object.fromEntries(BRANDS.map((b) => [b.id, b.name]));
writeFileSync(new URL('../web/brands.js', import.meta.url), `// GENERATED from src/lib/catalog.ts by scripts/gen-web-brands.ts. Do not edit.\nwindow.WL_BRANDS = ${JSON.stringify(map, null, 2)};\n`);

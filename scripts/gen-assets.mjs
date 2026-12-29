// Generates the app icon, adaptive icon, splash, notification icon and favicon from one heart mark.
// Usage: node scripts/gen-assets.mjs   (needs playwright; writes to ./assets)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = new URL('../assets/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const HEART = 'M512 790 C 310 650 226 545 226 428 C 226 338 294 276 374 276 C 436 276 489 308 512 358 C 535 308 588 276 650 276 C 730 276 798 338 798 428 C 798 545 714 650 512 790 Z';
const svg = ({ size, bg, fg, scale = 1, fill = 'none', stroke = 44 }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}<g transform="translate(512 512) scale(${scale}) translate(-512 -512)"><path d="${HEART}" fill="${fill}" stroke="${fg}" stroke-width="${stroke}" stroke-linejoin="round"/></g></svg>`;

const jobs = [
  ['icon.png', 1024, svg({ size: 1024, bg: '#0a0a0a', fg: '#ffffff' }), false],                         // iOS/App Store: opaque square, no alpha needed
  ['adaptive-icon.png', 1024, svg({ size: 1024, fg: '#ffffff', scale: 0.78 }), true],                    // Android foreground, kept inside the safe zone
  ['splash-icon.png', 512, svg({ size: 512, fg: '#0a0a0a', scale: 0.9 }), true],
  ['notification-icon.png', 96, svg({ size: 96, fg: '#ffffff', fill: '#ffffff', stroke: 10, scale: 0.95 }), true],
  ['favicon.png', 48, svg({ size: 48, bg: '#0a0a0a', fg: '#ffffff', stroke: 60 }), false],
];
const b = await chromium.launch();
const p = await b.newPage();
for (const [name, size, markup, transparent] of jobs) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>html,body{margin:0;background:${transparent ? 'transparent' : '#fff'}}</style>${markup}`);
  await p.screenshot({ path: OUT + name, omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
  console.log('wrote', name, size);
}
await b.close();

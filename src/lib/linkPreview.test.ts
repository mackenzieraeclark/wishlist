import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProductHtml, parsePrice, normalizeUrl } from './linkPreview.ts';

test('open graph + product price meta', () => {
  const html = `<head><title>x</title>
  <meta property="og:title" content="Atom Hoody &amp; Co">
  <meta property="og:image" content="/img/a.jpg">
  <meta property="product:price:amount" content="249.00">
  <meta property="product:price:currency" content="USD"></head>`;
  const p = parseProductHtml(html, 'https://shop.example.com/p/1');
  assert.equal(p.title, 'Atom Hoody & Co');
  assert.equal(p.imageUrl, 'https://shop.example.com/img/a.jpg');
  assert.equal(p.price, 249);
  assert.equal(p.currency, 'USD');
});

test('json-ld product wins, nested offers', () => {
  const ld = { '@context': 'https://schema.org', '@graph': [{ '@type': 'Product', name: 'Mug', image: ['https://c.com/m.png'], brand: { name: 'Pottery' }, offers: { '@type': 'Offer', price: '18.50', priceCurrency: 'USD' } }] };
  const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  const p = parseProductHtml(html, 'https://c.com/x');
  assert.deepEqual([p.title, p.imageUrl, p.price, p.brand], ['Mug', 'https://c.com/m.png', 18.5, 'Pottery']);
});

test('content-before-property meta order', () => {
  const p = parseProductHtml('<meta content="https://i.com/z.jpg" property="og:image">', 'https://i.com');
  assert.equal(p.imageUrl, 'https://i.com/z.jpg');
});

test('price formats', () => {
  assert.equal(parsePrice('$1,234.50'), 1234.5);
  assert.equal(parsePrice('1.234,50 €'), 1234.5);
  assert.equal(parsePrice('12,50'), 12.5);
  assert.equal(parsePrice('free'), null);
});

test('normalizeUrl', () => {
  assert.equal(normalizeUrl('arcteryx.com/shop'), 'https://arcteryx.com/shop');
  assert.equal(normalizeUrl('nonsense'), null);
});

test('apostrophes and ">" inside quoted attribute values are kept', () => {
  const html = `<meta property="og:title" content="Men's Atom Hoody">
    <meta content='Say "hi" > bye' property='og:description'>
    <meta property="og:site_name" content="Arc'teryx"><meta name="twitter:title" content="x">`;
  const p = parseProductHtml(html, 'https://a.com');
  assert.equal(p.title, "Men's Atom Hoody");
  assert.equal(p.brand, "Arc'teryx");
});
test('meta lookup ignores other tags and unrelated attributes', () => {
  const p = parseProductHtml('<meta property="og:image:alt" content="nope"><meta property="og:image" content="/a.jpg"><link rel="image_src" href="/z.jpg">', 'https://s.com/p');
  assert.equal(p.imageUrl, 'https://s.com/a.jpg');
});

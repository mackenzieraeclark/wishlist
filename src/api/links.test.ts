import test from 'node:test';
import assert from 'node:assert/strict';
import { shareLink, profileLink, isHttpUrl, cleanHandle, validHandle } from './links.ts';

test('links use the web domain when configured, the app scheme otherwise', () => {
  delete process.env.EXPO_PUBLIC_WEB_URL;
  assert.equal(shareLink('abc'), 'wishlist://s?t=abc');
  assert.equal(profileLink('nick.c'), 'wishlist://u/nick.c');
  process.env.EXPO_PUBLIC_WEB_URL = 'https://wishlist.app/ ';
  assert.equal(shareLink('abc'), 'https://wishlist.app/s/abc');
  assert.equal(profileLink('nick.c'), 'https://wishlist.app/u/nick.c');
  delete process.env.EXPO_PUBLIC_WEB_URL;
});
test('only http(s) urls are openable', () => {
  assert.ok(isHttpUrl('https://nike.com/x') && isHttpUrl('http://a.co'));
  for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'intent://x#Intent;end', 'tel:123', '', null, undefined, 'nike.com']) assert.ok(!isHttpUrl(bad), String(bad));
});
test('handles', () => {
  assert.equal(cleanHandle('  @@Nick.C '), 'nick.c');
  assert.ok(validHandle('nick_c.1') && !validHandle('ab') && !validHandle('has space') && !validHandle('a'.repeat(31)));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAuthCallback, appleFullName } from './oauth.ts';

test('callback: code in query', () => assert.deepEqual(parseAuthCallback('wishlist://auth-callback?code=abc123'), { code: 'abc123' }));
test('callback: code before fragment', () => assert.equal(parseAuthCallback('wishlist://auth-callback?code=abc#_=_').code, 'abc'));
test('callback: error in fragment', () => assert.equal(parseAuthCallback('wishlist://auth-callback#error=access_denied&error_description=User+cancelled').error, 'User cancelled'));
test('callback: nothing', () => assert.deepEqual(parseAuthCallback('wishlist://auth-callback'), {}));
test('apple name', () => {
  assert.equal(appleFullName({ givenName: 'Nick', familyName: 'Clark' }), 'Nick Clark');
  assert.equal(appleFullName({ givenName: 'Nick', familyName: null }), 'Nick');
  assert.equal(appleFullName(null), '');
});

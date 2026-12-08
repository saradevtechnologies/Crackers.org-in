// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOKEN_RE, cleanToken, deliveryToken, tokenHash } from './delivery-core.ts';

const SECRET = 'x'.repeat(40);
const SUB = '11111111-2222-3333-4444-555555555555';

test('token is 43 url-safe characters and the same on every print', () => {
  const t = deliveryToken(SECRET, SUB, 1);
  assert.match(t, TOKEN_RE);
  assert.equal(deliveryToken(SECRET, SUB, 1), t);
});

test('new version or other secret gives another token', () => {
  const t = deliveryToken(SECRET, SUB, 1);
  assert.notEqual(deliveryToken(SECRET, SUB, 2), t);
  assert.notEqual(deliveryToken('y'.repeat(40), SUB, 1), t);
});

test('token does not contain the order id', () => {
  assert.ok(!deliveryToken(SECRET, SUB, 1).includes('1111'));
});

test('hash is 43 characters and differs from the token', () => {
  const t = deliveryToken(SECRET, SUB, 1);
  assert.match(tokenHash(t), TOKEN_RE);
  assert.notEqual(tokenHash(t), t);
});

test('short secret is refused', () => {
  assert.throws(() => deliveryToken('short', SUB, 1));
});

test('cleanToken accepts only token-shaped input', () => {
  const t = deliveryToken(SECRET, SUB, 1);
  assert.equal(cleanToken(` ${t} `), t);
  assert.equal(cleanToken('abc'), null);
  assert.equal(cleanToken(t + '/'), null);
  assert.equal(cleanToken(null), null);
});

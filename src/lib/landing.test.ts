import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landingFor } from './landing.ts';
import { safeNext } from './safe-next.ts';

test('admins and sellers land in their own dashboard', () => {
  for (const next of ['', '/', '/account', '/orders/1', '/checkout', null]) {
    assert.equal(landingFor('admin', next), '/admin');
    assert.equal(landingFor('seller', next), '/seller');
  }
  assert.equal(landingFor('seller', '/admin'), '/seller');
  assert.equal(landingFor('admin', '/seller/orders'), '/admin');
  assert.equal(landingFor('seller', '/sellers-fake'), '/seller');
});

test('a page inside their own dashboard is kept', () => {
  assert.equal(landingFor('admin', '/admin/orders/5'), '/admin/orders/5');
  assert.equal(landingFor('seller', '/seller?registered=1'), '/seller?registered=1');
});

test('customers go back to where they were', () => {
  assert.equal(landingFor('customer', '/checkout'), '/checkout');
  assert.equal(landingFor('customer', ''), '/');
  assert.equal(landingFor(null, null), '/');
});

test('safeNext refuses other sites, including tricks browsers normalise', () => {
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', 'javascript:alert(1)']) {
    assert.equal(safeNext(bad), '/');
  }
  assert.equal(safeNext('/orders?x=1'), '/orders?x=1');
});

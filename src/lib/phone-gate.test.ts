import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneGate } from './phone-gate.ts';

const reset = { invite: false, recovery: true };
const invite = { invite: true, recovery: false };
const phone = '+919800000001';
const withCheck = (fn: () => void) => {
  process.env.RESET_PHONE_CHECK = 'true';
  try {
    fn();
  } finally {
    delete process.env.RESET_PHONE_CHECK;
  }
};

test('by default, resets need only the email code', () => {
  assert.equal(phoneGate(reset, { role: 'seller', account_type: 'retail', phone }), 'none');
  assert.equal(phoneGate(reset, { role: 'admin', account_type: 'retail', phone: null }), 'none');
  assert.equal(phoneGate(reset, { role: 'customer', account_type: 'bulk', phone }), 'none');
});

test('invites always go straight to the password form', () => {
  assert.equal(phoneGate(invite, { role: 'seller', account_type: 'retail', phone }), 'none');
  withCheck(() => assert.equal(phoneGate(invite, { role: 'seller', account_type: 'retail', phone }), 'none'));
});

test('with RESET_PHONE_CHECK, seller/admin/bulk resets need the mobile code', () => {
  withCheck(() => {
    assert.equal(phoneGate(reset, { role: 'seller', account_type: 'retail', phone }), 'code');
    assert.equal(phoneGate(reset, { role: 'admin', account_type: 'retail', phone }), 'code');
    assert.equal(phoneGate(reset, { role: 'customer', account_type: 'bulk', phone }), 'code');
    assert.equal(phoneGate(reset, { role: 'customer', account_type: 'retail', phone }), 'none');
  });
});

test('with RESET_PHONE_CHECK, seller/admin resets are blocked without a mobile', () => {
  withCheck(() => {
    assert.equal(phoneGate(reset, { role: 'seller', account_type: 'retail', phone: null }), 'blocked');
    assert.equal(phoneGate(reset, { role: 'customer', account_type: 'bulk', phone: null }), 'none');
  });
});

test('no verified email link or code: nothing to gate', () => {
  assert.equal(phoneGate({ invite: false, recovery: false }, { role: 'seller', account_type: 'retail', phone }), 'none');
});

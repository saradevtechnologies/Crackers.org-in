// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRows, matchPayment, parseAmount } from './statement-match.ts';

const table = [
  ['Date', 'Narration', 'Ref', 'Withdrawal', 'Deposit', 'Balance'],
  ['24/11/2026', 'UPI/412345678901/KUMAR/okaxis', '', '', '12,450.00', '1,02,450.00'],
  ['24/11/2026', 'NEFT-SBIN426123456789-SRI TRADERS', 'SBIN426123456789', '', '5,80,000.00', '6,82,450.00'],
  ['25/11/2026', 'UPI/498765432109/LAKSHMI', '', '', '2,000.00 CR', ''],
];
const rows = buildRows(table);

test('parses Indian money formats', () => {
  assert.equal(parseAmount('12,450.00'), 12450);
  assert.equal(parseAmount('₹ 5,80,000'), 580000);
  assert.equal(parseAmount('2,000.00 CR'), 2000);
  assert.equal(parseAmount('24/11/2026'), null);
  assert.equal(parseAmount('UPI'), null);
});

test('UPI UTR inside the narration + same amount = matched', () => {
  assert.equal(matchPayment(rows, '412345678901', 12450).status, 'matched');
});

test('bank reference with spaces/lower case still matches', () => {
  assert.equal(matchPayment(rows, 'sbin 4261 2345 6789', 580000).status, 'matched');
});

test('reference found but amount differs is flagged with the amounts seen', () => {
  const r = matchPayment(rows, '498765432109', 2300);
  assert.equal(r.status, 'amount_differs');
  assert.ok(r.seen?.includes(2000));
});

test('unknown or too-short references are not found', () => {
  assert.equal(matchPayment(rows, '111122223333', 100).status, 'not_found');
  assert.equal(matchPayment(rows, '1234', 12450).status, 'not_found');
  assert.equal(matchPayment(rows, null, 12450).status, 'not_found');
});

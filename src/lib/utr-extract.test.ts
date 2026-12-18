import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractUtr } from './utr-extract.ts';

test('Google Pay: UPI transaction ID on the next line', () => {
  const text = 'Paid to\nCRACKERS ORG IN\n₹2,500\nCompleted\n4 Dec 2026, 7:41 pm\nUPI transaction ID\n412345678901\nTo: crackers@okaxis\nFrom: +91 98765 43210';
  assert.equal(extractUtr(text), '412345678901');
});

test('PhonePe: UTR on the same line', () => {
  assert.equal(extractUtr('Transaction Successful\nTransaction ID T2612041941234567890\nUTR: 634512349876\nDebited from XXXX1234'), '634512349876');
});

test('Paytm: UPI Ref No, digits in groups', () => {
  assert.equal(extractUtr('Money Sent\nUPI Ref No: 4123 4567 8901\nOrder ORD-10001'), '412345678901');
});

test('a phone number is not a UTR', () => {
  assert.equal(extractUtr('Paid to +91 98765 43210\nAmount 500'), null);
});

test('OCR mistakes inside the number are fixed', () => {
  assert.equal(extractUtr('UTR 41234567O9l2'), '412345670912');
});

test('labelled number wins over another 12-digit number', () => {
  assert.equal(extractUtr('Account 123456789012\nUPI transaction ID\n998877665544'), '998877665544');
});

test('nothing found', () => {
  assert.equal(extractUtr('Payment failed'), null);
});

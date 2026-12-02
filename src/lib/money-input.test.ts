import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caretAfter, formatMoneyInput, groupIndian } from './money-input.ts';

test('Indian grouping', () => {
  assert.equal(groupIndian('5'), '5');
  assert.equal(groupIndian('500'), '500');
  assert.equal(groupIndian('5000'), '5,000');
  assert.equal(groupIndian('500000'), '5,00,000');
  assert.equal(groupIndian('12345678'), '1,23,45,678');
});

test('typing and pasting', () => {
  assert.deepEqual(formatMoneyInput('500000'), { raw: '500000', display: '5,00,000' });
  assert.deepEqual(formatMoneyInput('₹ 1,23,456.789'), { raw: '123456.78', display: '1,23,456.78' });
  assert.deepEqual(formatMoneyInput('1234.'), { raw: '1234', display: '1,234.' });
  assert.deepEqual(formatMoneyInput('.5'), { raw: '0.5', display: '0.5' });
  assert.deepEqual(formatMoneyInput('0005000'), { raw: '5000', display: '5,000' });
  assert.deepEqual(formatMoneyInput(''), { raw: '', display: '' });
  assert.deepEqual(formatMoneyInput('abc'), { raw: '', display: '' });
});

test('whole rupees only', () => {
  assert.deepEqual(formatMoneyInput('5000.75', 0), { raw: '5000', display: '5,000' });
});

test('caret stays after the same digit when commas move', () => {
  // typed "50000" (caret at end) → "50,000": caret at end
  assert.equal(caretAfter('50000', 5, '50,000'), 6);
  // typed a 1 after the first digit of "5,000": "51,000" with caret after "1" (position 2 in typed text)
  assert.equal(caretAfter('51,000', 2, '51,000'), 2);
  assert.equal(caretAfter('5,0000', 6, '50,000'), 6);
  assert.equal(caretAfter('', 0, ''), 0);
});

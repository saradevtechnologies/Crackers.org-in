import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { overall, templateParam, validSignature, waDigits, waLink } from './whatsapp-core.ts';

test('phone numbers get the country code', () => {
  assert.equal(waDigits('98765 43210'), '919876543210');
  assert.equal(waDigits('+919876543210'), '919876543210');
  assert.equal(waDigits('09876543210'), '919876543210');
  assert.equal(waLink('', 'a b'), 'https://wa.me/?text=a%20b');
});

test('template values have no line breaks and are never empty', () => {
  assert.equal(templateParam('a\n\nb\tc    d'), 'a b c d');
  assert.equal(templateParam(''), '-');
  assert.equal(templateParam('x'.repeat(2000)).length, 900);
});

test('webhook signature', () => {
  const sig = 'sha256=' + createHmac('sha256', 's').update('{}').digest('hex');
  assert.equal(validSignature('{}', sig, 's'), true);
  assert.equal(validSignature('{} ', sig, 's'), false);
  assert.equal(validSignature('{}', sig, undefined), false);
  assert.equal(validSignature('{}', null, 's'), false);
});

test('overall health', () => {
  const c = (state: 'ok' | 'bad' | 'info' | 'warn') => ({ key: state, label: '', state, detail: '' });
  assert.equal(overall([c('ok'), c('bad')]), false);
  assert.equal(overall([c('ok'), c('warn')]), true);
  assert.equal(overall([c('info')]), null);
});

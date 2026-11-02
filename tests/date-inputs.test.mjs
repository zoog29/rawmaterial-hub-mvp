import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getLinkedDateMinimumUpdate } from '../src/date-inputs.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('receipt date changes update only the expiry date minimum', () => {
  assert.deepEqual(getLinkedDateMinimumUpdate('receiptDate', '2026-05-10'), {
    targetName: 'expiryDate',
    min: '2026-05-10',
  });
});

test('test request date changes update only the result-notified date minimum', () => {
  assert.deepEqual(getLinkedDateMinimumUpdate('testRequestDate', '2026-05-10'), {
    targetName: 'resultNotifiedDate',
    min: '2026-05-10',
  });
});

test('typing in an expiry or result date does not rewrite that active field minimum', () => {
  assert.equal(getLinkedDateMinimumUpdate('expiryDate', '2026-05-10'), null);
  assert.equal(getLinkedDateMinimumUpdate('resultNotifiedDate', '2026-05-10'), null);
});

test('clearing a source date clears only its dependent minimum', () => {
  assert.deepEqual(getLinkedDateMinimumUpdate('receiptDate', ''), {
    targetName: 'expiryDate',
    min: '',
  });
});

test('every date input caps its valid year at four digits', () => {
  const dateInputs = html.match(/<input\b[^>]*type="date"[^>]*>/g) ?? [];
  assert.ok(dateInputs.length > 0, 'the page should contain date controls');
  assert.ok(dateInputs.every((input) => /max="9999-12-31"/.test(input)));
});

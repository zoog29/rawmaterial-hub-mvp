import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOutboundChoiceLabel, resolveOutboundChoice } from '../src/outbound-choices.mjs';
import * as choiceHelpers from '../src/outbound-choices.mjs';

const eligibleViews = [
  {
    batch: { id: 'b1', lotNumber: 'LOT-A1', testNumber: 'QC-101', receiptDate: '2026-11-02' },
    material: { name: 'Alpha Raw' },
    balance: 70,
  },
  {
    batch: { id: 'b2', lotNumber: 'LOT-A1', testNumber: 'QC-148', receiptDate: '2026-11-03' },
    material: { name: 'Alpha Raw' },
    balance: 40,
  },
];

test('formats searchable dropdown choices with material, lot, test, receipt date, and balance', () => {
  assert.equal(
    buildOutboundChoiceLabel(eligibleViews[0]),
    'Alpha Raw · LOT-A1 · QC-101 · 2026-11-02 · 잔여 70개',
  );
});

test('resolves only an exact unique outbound choice to its batch ID', () => {
  const label = buildOutboundChoiceLabel(eligibleViews[1]);
  assert.equal(resolveOutboundChoice(label, eligibleViews), 'b2');
  assert.equal(resolveOutboundChoice('Alpha', eligibleViews), null);
  assert.equal(resolveOutboundChoice('', eligibleViews), null);
});

test('refuses an ambiguous choice if multiple eligible batches share the same label', () => {
  const duplicates = [eligibleViews[0], { ...eligibleViews[0], batch: { ...eligibleViews[0].batch, id: 'b3' } }];
  const label = buildOutboundChoiceLabel(eligibleViews[0]);
  assert.equal(resolveOutboundChoice(label, duplicates), null);
});

test('filters suggestion labels by partial text without case sensitivity', () => {
  assert.equal(typeof choiceHelpers.filterChoiceLabels, 'function');
  const labels = eligibleViews.map(buildOutboundChoiceLabel);

  assert.deepEqual(choiceHelpers.filterChoiceLabels(labels, 'lot-a1'), labels);
  assert.deepEqual(choiceHelpers.filterChoiceLabels(labels, 'qc-148'), [labels[1]]);
  assert.deepEqual(choiceHelpers.filterChoiceLabels(labels, '  '), labels);
  assert.deepEqual(choiceHelpers.filterChoiceLabels(labels, 'no-match'), []);
});

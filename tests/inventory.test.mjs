import test from 'node:test';
import assert from 'node:assert/strict';
import * as inventory from '../src/inventory.mjs';
import * as sampleData from '../src/sample-data.mjs';

function requireFunction(name) {
  assert.equal(typeof inventory[name], 'function', `${name} must be exported`);
}

const materials = [
  { id: 'm1', name: 'Alpha Raw', manufacturer: 'Maker One' },
  { id: 'm2', name: 'Beta Raw', manufacturer: 'Maker Two' },
];

const batches = [
  { id: 'b1', materialId: 'm1', lotNumber: 'LOT-9', testNumber: 'QC-101', receiptDate: '2026-04-02', testStatus: '적합', expiryDate: '2099-12-31' },
  { id: 'b2', materialId: 'm1', lotNumber: 'LOT-9', testNumber: 'QC-148', receiptDate: '2026-04-10', testStatus: '적합', expiryDate: '2099-12-31' },
  { id: 'b3', materialId: 'm2', lotNumber: 'LOT-9', testNumber: 'QC-201', receiptDate: '2026-04-12', testStatus: '진행 중', expiryDate: '2099-12-31' },
];

const transactions = [
  { id: 't1', batchId: 'b1', type: 'inbound', quantity: 60, date: '2026-04-02' },
  { id: 't2', batchId: 'b1', type: 'outbound', quantity: 30, date: '2026-04-20' },
  { id: 't3', batchId: 'b2', type: 'inbound', quantity: 40, date: '2026-04-10' },
  { id: 't4', batchId: 'b3', type: 'inbound', quantity: 12, date: '2026-04-12' },
];

test('calculates remaining stock independently for each receipt/test batch', () => {
  requireFunction('calculateBatchBalance');
  assert.equal(inventory.calculateBatchBalance('b1', transactions), 30);
  assert.equal(inventory.calculateBatchBalance('b2', transactions), 40);
});

test('aggregates stock for the exact material and lot without merging batch records', () => {
  requireFunction('calculateLotBalance');
  requireFunction('calculateMaterialBalance');
  assert.equal(inventory.calculateLotBalance('m1', 'LOT-9', batches, transactions), 70);
  assert.equal(inventory.calculateMaterialBalance('m1', batches, transactions), 70);
  assert.equal(inventory.calculateLotBalance('m2', 'LOT-9', batches, transactions), 12);
});

test('searches by material name, lot number, and test number without case sensitivity', () => {
  requireFunction('searchBatches');
  assert.deepEqual(inventory.searchBatches('alpha', materials, batches).map((batch) => batch.id), ['b1', 'b2']);
  assert.deepEqual(inventory.searchBatches('lot-9', materials, batches).map((batch) => batch.id), ['b1', 'b2', 'b3']);
  assert.deepEqual(inventory.searchBatches('qc-148', materials, batches).map((batch) => batch.id), ['b2']);
});

test('seeds ten clearly named English sample materials for the visible material list', () => {
  const seeded = sampleData.createSampleData('2026-11-02');

  assert.deepEqual(seeded.materials.map((material) => material.name), [
    'Alpha Raw',
    'Beta Raw',
    'Gamma Raw',
    'Delta Raw',
    'Epsilon Raw',
    'Zeta Raw',
    'Eta Raw',
    'Theta Raw',
    'Iota Raw',
    'Kappa Raw',
  ]);
});

test('searches seeded app data by the displayed material, lot, and test identifiers', () => {
  const seeded = sampleData.createSampleData('2026-11-02');

  assert.deepEqual(
    inventory.searchBatches('Alpha Raw', seeded.materials, seeded.batches).map((batch) => batch.id),
    ['batch-001', 'batch-002'],
  );
  assert.deepEqual(
    inventory.searchBatches('LOT-A100', seeded.materials, seeded.batches).map((batch) => batch.id),
    ['batch-001', 'batch-002'],
  );
  assert.deepEqual(
    inventory.searchBatches('QC-101', seeded.materials, seeded.batches).map((batch) => batch.id),
    ['batch-001'],
  );
  assert.deepEqual(
    inventory.searchBatches('QC-148', seeded.materials, seeded.batches).map((batch) => batch.id),
    ['batch-002'],
  );
});

test('marks expired, 15-day, and 30-day dates separately from normal expiry', () => {
  requireFunction('getExpiryState');
  const today = '2026-11-02';
  assert.deepEqual(inventory.getExpiryState('2026-11-01', today), { state: 'expired', daysRemaining: -1 });
  assert.deepEqual(inventory.getExpiryState('2026-11-17', today), { state: 'imminent', daysRemaining: 15 });
  assert.deepEqual(inventory.getExpiryState('2026-12-02', today), { state: 'imminent', daysRemaining: 30 });
  assert.deepEqual(inventory.getExpiryState('2026-12-03', today), { state: 'normal', daysRemaining: 31 });
});

test('allows outbound only from an adequate, unexpired batch within its balance', () => {
  requireFunction('validateOutbound');
  assert.deepEqual(inventory.validateOutbound(batches[0], 70, 30), { ok: true });
});

test('blocks outbound from untested, in-progress, unsuitable, and expired batches', () => {
  requireFunction('validateOutbound');
  for (const testStatus of ['의뢰 전', '진행 중', '부적합']) {
    assert.deepEqual(
      inventory.validateOutbound({ ...batches[0], testStatus }, 70, 1),
      { ok: false, reason: 'test-status' },
    );
  }
  assert.deepEqual(
    inventory.validateOutbound({ ...batches[0], expiryDate: '2000-01-01' }, 70, 1),
    { ok: false, reason: 'expired' },
  );
});

test('rejects zero, negative, fractional, and over-balance outbound quantities', () => {
  requireFunction('validateOutbound');
  for (const quantity of [0, -1, 1.5, Number.NaN]) {
    assert.deepEqual(inventory.validateOutbound(batches[0], 70, quantity), { ok: false, reason: 'invalid-quantity' });
  }
  assert.deepEqual(inventory.validateOutbound(batches[0], 70, 71), { ok: false, reason: 'insufficient-stock' });
});

test('seeds ten materials and realistic separate receipt/test batches with expiry examples', () => {
  assert.equal(typeof sampleData.createSampleData, 'function', 'createSampleData must be exported');
  requireFunction('getExpiryState');
  const today = new Date(2026, 10, 4);
  const seeded = sampleData.createSampleData(today);

  assert.equal(seeded.materials.length, 10);
  const grouped = new Map();
  for (const batch of seeded.batches) {
    const key = `${batch.materialId}::${batch.lotNumber}`;
    grouped.set(key, [...(grouped.get(key) ?? []), batch]);
  }
  const repeatedLot = [...grouped.values()].find((group) => group.length >= 2);
  assert.ok(repeatedLot, 'at least one material/lot must have multiple receipt/test batches');
  assert.notEqual(repeatedLot[0].testNumber, repeatedLot[1].testNumber);
  assert.notEqual(repeatedLot[0].receiptDate, repeatedLot[1].receiptDate);

  const statuses = new Set(seeded.batches.map((batch) => batch.testStatus));
  for (const status of ['의뢰 전', '진행 중', '적합', '부적합']) assert.ok(statuses.has(status));

  const expiryStates = new Set(seeded.batches.map((batch) => inventory.getExpiryState(batch.expiryDate, today).state));
  for (const state of ['expired', 'imminent', 'normal']) assert.ok(expiryStates.has(state));

  const betaBatch = seeded.batches.find((batch) => batch.id === 'batch-003');
  assert.equal(betaBatch.expiryDate, '2026-11-03');
  assert.deepEqual(inventory.getExpiryState(betaBatch.expiryDate, today), { state: 'expired', daysRemaining: -1 });
  assert.deepEqual(inventory.validateOutbound(betaBatch, 100, 1), { ok: false, reason: 'expired' });
});

test('records a new inbound receipt/test batch without merging a same-material/same-lot batch', () => {
  requireFunction('recordInboundReceipt');
  const state = { materials, batches: batches.slice(0, 2), transactions: [transactions[0], transactions[2]] };
  const newBatch = { ...batches[0], id: 'b4', testNumber: 'QC-199', receiptDate: '2026-05-01' };
  const next = inventory.recordInboundReceipt(state, newBatch, 20, 't5');

  assert.equal(state.batches.length, 2);
  assert.equal(next.batches.length, 3);
  assert.equal(next.transactions.length, 3);
  assert.equal(next.transactions[2].batchId, 'b4');
  assert.equal(inventory.calculateBatchBalance('b4', next.transactions), 20);
  assert.equal(inventory.calculateLotBalance('m1', 'LOT-9', next.batches, next.transactions), 120);
});

test('records outbound only against the selected receipt/test batch', () => {
  requireFunction('recordOutbound');
  const state = { materials, batches: batches.slice(0, 2), transactions: [transactions[0], transactions[2]] };
  const result = inventory.recordOutbound(state, 'b1', 30, 't5', '2026-05-01', '2026-05-01');

  assert.equal(result.ok, true);
  assert.equal(state.transactions.length, 2);
  assert.equal(inventory.calculateBatchBalance('b1', result.state.transactions), 30);
  assert.equal(inventory.calculateBatchBalance('b2', result.state.transactions), 40);
  assert.equal(inventory.calculateLotBalance('m1', 'LOT-9', result.state.batches, result.state.transactions), 70);
});

test('rejected outbound leaves the receipt/test batch ledger unchanged', () => {
  requireFunction('recordOutbound');
  const expiredBatch = { ...batches[0], id: 'expired', expiryDate: '2000-01-01' };
  const state = {
    materials,
    batches: [...batches.slice(0, 3), expiredBatch],
    transactions: [...transactions, { id: 't5', batchId: 'expired', type: 'inbound', quantity: 10, date: '1999-12-01' }],
  };
  const cases = [
    ['b3', 1, 'test-status'],
    ['expired', 1, 'expired'],
    ['b1', 1.5, 'invalid-quantity'],
    ['b1', 61, 'insufficient-stock'],
  ];

  for (const [batchId, quantity, reason] of cases) {
    const rejected = inventory.recordOutbound(state, batchId, quantity, 'rejected', '2026-05-01', '2026-05-01');
    assert.equal(rejected.ok, false);
    assert.equal(rejected.reason, reason);
    assert.equal(rejected.state, state);
    assert.equal(rejected.state.transactions.length, state.transactions.length);
  }
});

test('rejects inbound receipts with non-integer quantities or duplicate batch IDs', () => {
  requireFunction('recordInboundReceipt');
  const state = { materials, batches: batches.slice(0, 2), transactions: [transactions[0], transactions[2]] };
  const newBatch = { ...batches[0], id: 'b4', testNumber: 'QC-199', receiptDate: '2026-05-01' };
  assert.throws(() => inventory.recordInboundReceipt(state, newBatch, 1.5, 't5'), RangeError);
  assert.throws(() => inventory.recordInboundReceipt(state, newBatch, 0, 't5'), RangeError);
  assert.throws(() => inventory.recordInboundReceipt(state, batches[0], 20, 't5'), RangeError);
});

test('builds a batch view with exact and aggregate balances, expiry state, and issue eligibility', () => {
  requireFunction('buildBatchViewModel');
  const today = '2026-04-02';
  const view = inventory.buildBatchViewModel(batches[0], materials, batches, transactions, today);

  assert.equal(view.material.name, 'Alpha Raw');
  assert.equal(view.balance, 30);
  assert.equal(view.lotBalance, 70);
  assert.equal(view.materialBalance, 70);
  assert.equal(view.expiry.state, 'normal');
  assert.ok(view.expiry.daysRemaining > 30);
  assert.equal(view.canIssue, true);

  const imminent = inventory.buildBatchViewModel(
    { ...batches[0], expiryDate: '2026-04-17' }, materials, batches, transactions, today,
  );
  assert.deepEqual(imminent.expiry, { state: 'imminent', daysRemaining: 15 });
  assert.equal(imminent.canIssue, true);

  const expired = inventory.buildBatchViewModel(
    { ...batches[0], expiryDate: '2026-04-01' }, materials, batches, transactions, today,
  );
  assert.equal(expired.expiry.state, 'expired');
  assert.equal(expired.canIssue, false);
});

test('rejects expiry dates earlier than receipt dates on new receipt/test batches', () => {
  const state = { materials, batches: batches.slice(0, 2), transactions: [transactions[0], transactions[2]] };
  const batch = { ...batches[0], id: 'b5', receiptDate: '2026-05-01', expiryDate: '2026-04-30' };

  assert.throws(
    () => inventory.recordInboundReceipt(state, batch, 10, 't5'),
    { name: 'RangeError', message: 'expiry-before-receipt' },
  );
  const earlyResult = {
    ...batch,
    id: 'b7',
    receiptDate: '2026-05-01',
    expiryDate: '2026-06-01',
    testRequestDate: '2026-05-10',
    resultNotifiedDate: '2026-05-09',
  };
  assert.throws(
    () => inventory.recordInboundReceipt(state, earlyResult, 10, 't7'),
    { name: 'RangeError', message: 'result-before-request' },
  );
});

test('rejects result notification dates earlier than test request dates when editing a batch', () => {
  const state = { materials, batches, transactions };

  assert.throws(
    () => inventory.updateBatch(state, 'b1', {
      testRequestDate: '2026-04-20',
      resultNotifiedDate: '2026-04-19',
    }),
    { name: 'RangeError', message: 'result-before-request' },
  );
  assert.throws(
    () => inventory.updateBatch(state, 'b1', { expiryDate: '2026-04-01' }),
    { name: 'RangeError', message: 'expiry-before-receipt' },
  );
});

test('allows expiry and result dates on the same day as their respective start dates', () => {
  const state = { materials, batches: batches.slice(0, 2), transactions: [transactions[0], transactions[2]] };
  const batch = {
    ...batches[0],
    id: 'b6',
    receiptDate: '2026-05-01',
    expiryDate: '2026-05-01',
    testRequestDate: '2026-05-02',
    resultNotifiedDate: '2026-05-02',
  };
  const next = inventory.recordInboundReceipt(state, batch, 10, 't6');
  const edited = inventory.updateBatch(next, 'b6', {
    expiryDate: '2026-05-01',
    testRequestDate: '2026-05-02',
    resultNotifiedDate: '2026-05-02',
  });

  assert.equal(next.batches.at(-1).expiryDate, next.batches.at(-1).receiptDate);
  assert.equal(next.batches.at(-1).resultNotifiedDate, next.batches.at(-1).testRequestDate);
  assert.equal(edited.batches.at(-1).expiryDate, edited.batches.at(-1).receiptDate);
});
test('registers a material with trimmed fields and rejects duplicates ignoring case', () => {
  requireFunction('registerMaterial');
  const state = { materials: [...materials], batches, transactions };
  const next = inventory.registerMaterial(state, { id: 'm3', name: '  Gamma Raw ', manufacturer: '  Maker Three ' });

  assert.equal(state.materials.length, 2);
  assert.deepEqual(next.materials[2], { id: 'm3', name: 'Gamma Raw', manufacturer: 'Maker Three' });
  assert.throws(
    () => inventory.registerMaterial(state, { id: 'm4', name: ' alpha raw ', manufacturer: 'maker one' }),
    RangeError,
  );
  assert.throws(() => inventory.registerMaterial(state, { id: 'm1', name: 'Other', manufacturer: 'Maker' }), RangeError);
  assert.throws(() => inventory.registerMaterial(state, { id: 'm5', name: ' ', manufacturer: 'Maker' }), RangeError);
});

test('edits a material without breaking linked batches or movement history', () => {
  requireFunction('updateMaterial');
  const state = { materials, batches, transactions };
  const next = inventory.updateMaterial(state, 'm1', {
    name: '  Alpha Corrected ',
    manufacturer: '  Maker Updated ',
  });

  assert.deepEqual(next.materials[0], { id: 'm1', name: 'Alpha Corrected', manufacturer: 'Maker Updated' });
  assert.equal(next.batches, batches);
  assert.equal(next.transactions, transactions);
  assert.equal(state.materials[0].name, 'Alpha Raw');
});

test('rejects blank, duplicate, or unknown material edits', () => {
  requireFunction('updateMaterial');
  const state = { materials, batches, transactions };
  assert.throws(() => inventory.updateMaterial(state, 'm1', { name: ' ', manufacturer: 'Maker' }), RangeError);
  assert.throws(() => inventory.updateMaterial(state, 'm1', { name: 'Beta Raw', manufacturer: 'Maker Two' }), RangeError);
  assert.throws(() => inventory.updateMaterial(state, 'missing', { name: 'Name', manufacturer: 'Maker' }), RangeError);
});

 test('updates batch metadata and test status without changing the transaction ledger', () => {
  requireFunction('updateBatch');
  const state = { materials, batches, transactions };
  const next = inventory.updateBatch(state, 'b3', {
    testStatus: '적합',
    resultNotifiedDate: '2026-04-20',
    lotNumber: 'LOT-9B',
  });

  assert.equal(next.batches.find((batch) => batch.id === 'b3').testStatus, '적합');
  assert.equal(next.batches.find((batch) => batch.id === 'b3').lotNumber, 'LOT-9B');
  assert.equal(next.transactions, transactions);
  assert.equal(inventory.buildBatchViewModel(next.batches[2], materials, next.batches, transactions).canIssue, true);
  assert.throws(() => inventory.updateBatch(state, 'b3', { testStatus: '승인' }), RangeError);
  assert.throws(() => inventory.updateBatch(state, 'b3', { expiryDate: '2026-02-31' }), RangeError);
});

test('corrects transaction quantity and date while preserving transaction type and batch', () => {
  requireFunction('updateTransaction');
  const state = { materials, batches, transactions };
  const result = inventory.updateTransaction(state, 't1', { quantity: 70, date: '2026-04-03' });

  assert.equal(result.ok, true);
  assert.deepEqual(result.state.transactions[0], {
    id: 't1', batchId: 'b1', type: 'inbound', quantity: 70, date: '2026-04-03',
  });
  assert.equal(inventory.calculateBatchBalance('b1', result.state.transactions), 40);
  assert.equal(state.transactions[0].quantity, 60);
});

test('rejects invalid transaction corrections and any correction that makes stock negative', () => {
  requireFunction('updateTransaction');
  const state = { materials, batches, transactions };
  for (const changes of [
    { quantity: 0, date: '2026-04-03' },
    { quantity: 1.5, date: '2026-04-03' },
    { quantity: 70, date: '2026-02-31' },
  ]) {
    const invalid = inventory.updateTransaction(state, 't1', changes);
    assert.equal(invalid.ok, false);
    assert.equal(invalid.state, state);
  }
  const lowerInbound = inventory.updateTransaction(state, 't1', { quantity: 20, date: '2026-04-02' });
  const higherOutbound = inventory.updateTransaction(state, 't2', { quantity: 61, date: '2026-04-20' });
  assert.equal(lowerInbound.reason, 'negative-stock');
  assert.equal(higherOutbound.reason, 'negative-stock');
  assert.equal(lowerInbound.state, state);
  assert.equal(higherOutbound.state, state);
});

test('rejects transaction dates with more than four year digits', () => {
  const state = { materials, batches, transactions };
  const result = inventory.recordOutbound(state, 'b1', 1, 't5', '22222-04-21', '2026-04-20');

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'invalid-date');
  assert.equal(result.state, state);
});

test('rejects five-digit years in receipt/test batch date fields', () => {
  const state = { materials, batches, transactions };
  const batch = { ...batches[0], id: 'b8', expiryDate: '22222-12-31' };

  assert.throws(() => inventory.recordInboundReceipt(state, batch, 1, 't8'), RangeError);
  assert.throws(() => inventory.updateBatch(state, 'b1', { expiryDate: '22222-12-31' }), RangeError);
});

test('deletes outbound transactions but guards inbound deletion when it would create negative stock', () => {
  requireFunction('deleteTransaction');
  const state = { materials, batches, transactions };
  const outboundDeleted = inventory.deleteTransaction(state, 't2');
  assert.equal(outboundDeleted.ok, true);
  assert.equal(inventory.calculateBatchBalance('b1', outboundDeleted.state.transactions), 60);
  const inboundBlocked = inventory.deleteTransaction(state, 't1');
  assert.equal(inboundBlocked.ok, false);
  assert.equal(inboundBlocked.reason, 'negative-stock');
  assert.equal(inboundBlocked.state, state);
});

test('sorts movement history by date descending and newest insertion first on the same day', () => {
  requireFunction('sortTransactionsForDisplay');
  const history = [
    { id: 'old-same-day', date: '2026-11-02' },
    { id: 'prior-day', date: '2026-11-01' },
    { id: 'newest-same-day', date: '2026-11-02' },
  ];
  const sorted = inventory.sortTransactionsForDisplay(history);

  assert.deepEqual(sorted.map((transaction) => transaction.id), [
    'newest-same-day', 'old-same-day', 'prior-day',
  ]);
  assert.deepEqual(history.map((transaction) => transaction.id), [
    'old-same-day', 'prior-day', 'newest-same-day',
  ]);
});

test('uppercases English lot and test identifiers on inbound receipt without changing symbols', () => {
  const state = { materials, batches: batches.slice(0, 2), transactions: [transactions[0], transactions[2]] };
  const batch = {
    ...batches[0],
    id: 'b9',
    lotNumber: 'lot-010/a',
    testNumber: 'qc_555+ab',
    receiptDate: '2026-05-01',
  };
  const next = inventory.recordInboundReceipt(state, batch, 5, 't9');

  assert.equal(next.batches.at(-1).lotNumber, 'LOT-010/A');
  assert.equal(next.batches.at(-1).testNumber, 'QC_555+AB');
  assert.equal(batch.lotNumber, 'lot-010/a');
});

test('uppercases English lot and test identifiers on batch edit', () => {
  const state = { materials, batches, transactions };
  const next = inventory.updateBatch(state, 'b1', {
    lotNumber: 'lot-010/a',
    testNumber: 'qc_555+ab',
  });
  const updated = next.batches.find((batch) => batch.id === 'b1');

  assert.equal(updated.lotNumber, 'LOT-010/A');
  assert.equal(updated.testNumber, 'QC_555+AB');
});

test('normalizes legacy lowercase batch identifiers immutably', () => {
  requireFunction('normalizeBatchIdentifiers');
  const legacyState = {
    materials,
    batches: [{ ...batches[0], lotNumber: 'lot-010', testNumber: 'qc-555' }],
    transactions,
  };
  const normalized = inventory.normalizeBatchIdentifiers(legacyState);

  assert.equal(normalized.batches[0].lotNumber, 'LOT-010');
  assert.equal(normalized.batches[0].testNumber, 'QC-555');
  assert.equal(legacyState.batches[0].lotNumber, 'lot-010');
  assert.equal(normalized.transactions, transactions);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as storage from '../src/storage.mjs';

function requireFunction(name) {
  assert.equal(typeof storage[name], 'function', `${name} must be exported`);
}

function createMemoryStorage(initialEntries = []) {
  const values = new Map(initialEntries);
  return {
    values,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
  };
}

const seedState = {
  materials: [{ id: 'm1', name: '가상 원료 01', manufacturer: '가상 제조사 01' }],
  batches: [{ id: 'b1', materialId: 'm1', lotNumber: 'LOT-1', testNumber: 'QC-1', receiptDate: '2026-04-01', testStatus: '적합', expiryDate: '2026-12-31' }],
  transactions: [{ id: 't1', batchId: 'b1', type: 'inbound', quantity: 60, date: '2026-04-01' }],
};

test('seeds the app state when empty and preserves unrelated browser keys', () => {
  assert.equal(typeof storage.APP_STORAGE_KEY, 'string', 'APP_STORAGE_KEY must be exported');
  requireFunction('loadAppState');
  const memory = createMemoryStorage([['other-app-key', 'keep me']]);
  const loaded = storage.loadAppState(memory, seedState);

  assert.deepEqual(loaded, seedState);
  assert.deepEqual(JSON.parse(memory.getItem(storage.APP_STORAGE_KEY)), seedState);
  assert.equal(memory.getItem('other-app-key'), 'keep me');
});

test('saves and restores app state from its namespaced key', () => {
  requireFunction('saveAppState');
  requireFunction('loadAppState');
  const memory = createMemoryStorage();
  const changed = { ...seedState, transactions: [...seedState.transactions, { id: 't2', batchId: 'b1', type: 'outbound', quantity: 10, date: '2026-04-02' }] };

  storage.saveAppState(changed, memory);
  assert.deepEqual(storage.loadAppState(memory, seedState), changed);
});

test('migrates orphaned batches left by older transaction deletions', () => {
  const savedState = {
    materials: [
      { id: 'm1', name: 'Sample A', manufacturer: 'Maker A' },
      { id: 'm2', name: 'Sample B', manufacturer: 'Maker B' },
    ],
    batches: [
      { id: 'b1', materialId: 'm1', lotNumber: 'LOT-1', testNumber: 'QC-1' },
      { id: 'b2', materialId: 'm2', lotNumber: 'LOT-2', testNumber: 'QC-2' },
    ],
    transactions: [{ id: 't2', batchId: 'b2', type: 'inbound', quantity: 10, date: '2026-04-01' }],
  };
  const memory = createMemoryStorage([[storage.APP_STORAGE_KEY, JSON.stringify(savedState)]]);

  const loaded = storage.loadAppState(memory, seedState);

  assert.deepEqual(loaded.batches.map((batch) => batch.id), ['b2']);
  assert.deepEqual(loaded.transactions, savedState.transactions);
  assert.deepEqual(loaded.materials, savedState.materials);
  assert.deepEqual(JSON.parse(memory.getItem(storage.APP_STORAGE_KEY)), loaded);
});

test('renames only legacy built-in material labels in saved state and preserves records', () => {
  const savedState = {
    materials: [
      { id: 'material-01', name: '가상 원료 03', manufacturer: '가상 제조사 01' },
      { id: 'material-02', name: '가상원료03', manufacturer: '가상 제조사 02' },
      { id: 'material-11', name: '가상 원료 03', manufacturer: '사용자 제조사' },
      { id: 'custom-01', name: 'Custom Raw', manufacturer: '사용자 제조사' },
    ],
    batches: [{ id: 'batch-001', materialId: 'material-01', lotNumber: 'LOT-A100', testNumber: 'QC-101' }],
    transactions: [{ id: 'inbound-001', batchId: 'batch-001', type: 'inbound', quantity: 60, date: '2026-04-01' }],
  };
  const memory = createMemoryStorage([
    [storage.APP_STORAGE_KEY, JSON.stringify(savedState)],
    ['other-app-key', 'keep me'],
  ]);

  const loaded = storage.loadAppState(memory, seedState);

  assert.deepEqual(loaded.materials.map((material) => material.name), [
    'Alpha Raw',
    'Beta Raw',
    '가상 원료 03',
    'Custom Raw',
  ]);
  assert.deepEqual(loaded.batches, savedState.batches);
  assert.deepEqual(loaded.transactions, savedState.transactions);
  assert.deepEqual(JSON.parse(memory.getItem(storage.APP_STORAGE_KEY)), loaded);
  assert.equal(memory.getItem('other-app-key'), 'keep me');
});

test('recovers malformed saved JSON from seed data without clearing unrelated keys', () => {
  requireFunction('loadAppState');
  const memory = createMemoryStorage([
    ['rawmaterial-hub-state-v1', '{bad json'],
    ['other-app-key', 'keep me'],
  ]);
  const loaded = storage.loadAppState(memory, seedState);

  assert.deepEqual(loaded, seedState);
  assert.deepEqual(JSON.parse(memory.getItem('rawmaterial-hub-state-v1')), seedState);
  assert.equal(memory.getItem('other-app-key'), 'keep me');
});

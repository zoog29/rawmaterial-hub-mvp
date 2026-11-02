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

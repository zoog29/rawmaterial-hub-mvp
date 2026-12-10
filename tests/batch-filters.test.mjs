import test from 'node:test';
import assert from 'node:assert/strict';
import { filterBatchViews } from '../src/batch-filters.mjs';

const views = [
  { batch: { id: 'pass-normal', testStatus: '적합' }, expiry: { state: 'normal' } },
  { batch: { id: 'pass-imminent', testStatus: '적합' }, expiry: { state: 'imminent' } },
  { batch: { id: 'work-normal', testStatus: '진행 중' }, expiry: { state: 'normal' } },
  { batch: { id: 'reject-expired', testStatus: '부적합' }, expiry: { state: 'expired' } },
];

test('filters receipt/test batches by test status and expiry status together', () => {
  const filtered = filterBatchViews(views, { testStatus: '적합', expiryStatus: 'normal' });
  assert.deepEqual(filtered.map((view) => view.batch.id), ['pass-normal']);
});

test('each batch filter can be used independently', () => {
  assert.deepEqual(filterBatchViews(views, { testStatus: '진행 중' }).map((view) => view.batch.id), ['work-normal']);
  assert.deepEqual(filterBatchViews(views, { expiryStatus: 'expired' }).map((view) => view.batch.id), ['reject-expired']);
});

test('all filter values retain the full result set', () => {
  assert.deepEqual(filterBatchViews(views, { testStatus: 'all', expiryStatus: 'all' }), views);
  assert.deepEqual(filterBatchViews(views), views);
});

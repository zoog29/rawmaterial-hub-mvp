import { uppercaseEnglishLetters } from './identifier-inputs.mjs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function calendarDayNumber(value) {
  let year;
  let month;
  let day;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new RangeError('Date must be valid.');
    }
    year = value.getFullYear();
    month = value.getMonth() + 1;
    day = value.getDate();
  } else if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      throw new RangeError('Date must use YYYY-MM-DD format.');
    }
    [, year, month, day] = match.map((part) => Number(part));
  } else {
    throw new RangeError('Date must be a Date object or YYYY-MM-DD string.');
  }

  const timestamp = Date.UTC(year, month - 1, day);
  const normalized = new Date(timestamp);
  if (
    normalized.getUTCFullYear() !== year
    || normalized.getUTCMonth() + 1 !== month
    || normalized.getUTCDate() !== day
  ) {
    throw new RangeError('Date must be a real calendar date.');
  }

  return timestamp / MS_PER_DAY;
}

export function calculateBatchBalance(batchId, transactions) {
  return transactions.reduce((balance, transaction) => {
    if (transaction.batchId !== batchId) return balance;
    if (transaction.type === 'inbound') return balance + transaction.quantity;
    if (transaction.type === 'outbound') return balance - transaction.quantity;
    return balance;
  }, 0);
}

export function sortTransactionsForDisplay(transactions) {
  return transactions
    .map((transaction, index) => ({ transaction, index }))
    .sort((left, right) => right.transaction.date.localeCompare(left.transaction.date)
      || right.index - left.index)
    .map(({ transaction }) => transaction);
}

export function calculateLotBalance(materialId, lotNumber, batches, transactions) {
  return batches
    .filter((batch) => batch.materialId === materialId && batch.lotNumber === lotNumber)
    .reduce((total, batch) => total + calculateBatchBalance(batch.id, transactions), 0);
}

export function calculateMaterialBalance(materialId, batches, transactions) {
  return batches
    .filter((batch) => batch.materialId === materialId)
    .reduce((total, batch) => total + calculateBatchBalance(batch.id, transactions), 0);
}

export function searchBatches(query, materials, batches) {
  const normalizedQuery = String(query ?? '').trim().toLocaleLowerCase();
  if (!normalizedQuery) return [...batches];

  const materialNames = new Map(materials.map((material) => [material.id, material.name]));
  return batches.filter((batch) => [
    materialNames.get(batch.materialId),
    batch.lotNumber,
    batch.testNumber,
  ].some((value) => String(value ?? '').toLocaleLowerCase().includes(normalizedQuery)));
}

export function getExpiryState(expiryDate, today = new Date()) {
  const daysRemaining = calendarDayNumber(expiryDate) - calendarDayNumber(today);
  if (daysRemaining < 0) return { state: 'expired', daysRemaining };
  if (daysRemaining <= 30) return { state: 'imminent', daysRemaining };
  return { state: 'normal', daysRemaining };
}

export function validateOutbound(batch, currentBalance, quantity, today = new Date()) {
  if (batch.testStatus !== '적합') {
    return { ok: false, reason: 'test-status' };
  }
  if (getExpiryState(batch.expiryDate, today).state === 'expired') {
    return { ok: false, reason: 'expired' };
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { ok: false, reason: 'invalid-quantity' };
  }
  if (!Number.isFinite(currentBalance) || currentBalance < quantity) {
    return { ok: false, reason: 'insufficient-stock' };
  }
  return { ok: true };
}

function validateBatchDateOrder(batch) {
  const receiptDay = calendarDayNumber(batch.receiptDate);
  const expiryDay = calendarDayNumber(batch.expiryDate);
  if (expiryDay < receiptDay) {
    throw new RangeError('expiry-before-receipt');
  }

  if (batch.testRequestDate && batch.resultNotifiedDate) {
    const requestDay = calendarDayNumber(batch.testRequestDate);
    const resultDay = calendarDayNumber(batch.resultNotifiedDate);
    if (resultDay < requestDay) {
      throw new RangeError('result-before-request');
    }
  }
}

export function recordInboundReceipt(state, batch, quantity, transactionId) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new RangeError('Inbound quantity must be a positive integer.');
  }
  if (state.batches.some((existing) => existing.id === batch.id)) {
    throw new RangeError('Receipt/test batch ID must be unique.');
  }
  const normalizedBatch = {
    ...batch,
    lotNumber: uppercaseEnglishLetters(String(batch.lotNumber ?? '').trim()),
    testNumber: uppercaseEnglishLetters(String(batch.testNumber ?? '').trim()),
  };
  validateBatchDateOrder(normalizedBatch);

  return {
    ...state,
    batches: [...state.batches, normalizedBatch],
    transactions: [...state.transactions, {
      id: transactionId,
      batchId: normalizedBatch.id,
      type: 'inbound',
      quantity,
      date: normalizedBatch.receiptDate,
    }],
  };
}

export function normalizeBatchIdentifiers(state) {
  let changed = false;
  const batches = state.batches.map((batch) => {
    const lotNumber = uppercaseEnglishLetters(String(batch.lotNumber ?? '').trim());
    const testNumber = uppercaseEnglishLetters(String(batch.testNumber ?? '').trim());
    if (lotNumber === batch.lotNumber && testNumber === batch.testNumber) return batch;
    changed = true;
    return { ...batch, lotNumber, testNumber };
  });
  return changed ? { ...state, batches } : state;
}

export function recordOutbound(state, batchId, quantity, transactionId, date, today = new Date()) {
  const batch = state.batches.find((item) => item.id === batchId);
  if (!batch) return { ok: false, state, reason: 'batch-not-found' };
  try {
    calendarDayNumber(date);
  } catch {
    return { ok: false, state, reason: 'invalid-date' };
  }

  const balance = calculateBatchBalance(batchId, state.transactions);
  const validation = validateOutbound(batch, balance, quantity, today);
  if (!validation.ok) return { ...validation, state };

  return {
    ok: true,
    state: {
      ...state,
      transactions: [...state.transactions, {
        id: transactionId,
        batchId,
        type: 'outbound',
        quantity,
        date,
      }],
    },
  };
}

export function registerMaterial(state, material) {
  const normalized = {
    ...material,
    id: String(material.id ?? '').trim(),
    name: String(material.name ?? '').trim(),
    manufacturer: String(material.manufacturer ?? '').trim(),
  };
  if (!normalized.id || !normalized.name || !normalized.manufacturer) {
    throw new RangeError('Material ID, name, and manufacturer are required.');
  }
  if (state.materials.some((item) => item.id === normalized.id)) {
    throw new RangeError('Material ID must be unique.');
  }
  const normalizedName = normalized.name.toLocaleLowerCase();
  const normalizedManufacturer = normalized.manufacturer.toLocaleLowerCase();
  if (state.materials.some((item) => item.name.trim().toLocaleLowerCase() === normalizedName
    && item.manufacturer.trim().toLocaleLowerCase() === normalizedManufacturer)) {
    throw new RangeError('This material and manufacturer already exist.');
  }
  return { ...state, materials: [...state.materials, normalized] };
}

export function updateMaterial(state, materialId, changes) {
  const existing = state.materials.find((material) => material.id === materialId);
  if (!existing) throw new RangeError('Material was not found.');
  if (Object.keys(changes).some((key) => !['name', 'manufacturer'].includes(key))) {
    throw new RangeError('Only material name and manufacturer can be edited.');
  }

  const updated = {
    ...existing,
    name: String(changes.name ?? existing.name).trim(),
    manufacturer: String(changes.manufacturer ?? existing.manufacturer).trim(),
  };
  if (!updated.name || !updated.manufacturer) {
    throw new RangeError('Material name and manufacturer are required.');
  }
  const normalizedName = updated.name.toLocaleLowerCase();
  const normalizedManufacturer = updated.manufacturer.toLocaleLowerCase();
  if (state.materials.some((material) => material.id !== materialId
    && material.name.trim().toLocaleLowerCase() === normalizedName
    && material.manufacturer.trim().toLocaleLowerCase() === normalizedManufacturer)) {
    throw new RangeError('This material and manufacturer already exist.');
  }

  return {
    ...state,
    materials: state.materials.map((material) => (material.id === materialId ? updated : material)),
  };
}

const TEST_STATUSES = new Set(['의뢰 전', '진행 중', '적합', '부적합']);
const EDITABLE_BATCH_FIELDS = new Set([
  'materialId', 'lotNumber', 'testNumber', 'receiptDate',
  'testRequestDate', 'resultNotifiedDate', 'expiryDate', 'testStatus',
]);

function normalizeOptionalDate(value) {
  const normalized = String(value ?? '').trim();
  if (!normalized) return null;
  calendarDayNumber(normalized);
  return normalized;
}

export function updateBatch(state, batchId, changes) {
  const existing = state.batches.find((batch) => batch.id === batchId);
  if (!existing) throw new RangeError('Receipt/test batch was not found.');
  if (Object.keys(changes).some((key) => !EDITABLE_BATCH_FIELDS.has(key))) {
    throw new RangeError('Only receipt/test batch details can be edited.');
  }

  const batch = { ...existing, ...changes };
  batch.materialId = String(batch.materialId ?? '').trim();
  batch.lotNumber = uppercaseEnglishLetters(String(batch.lotNumber ?? '').trim());
  batch.testNumber = uppercaseEnglishLetters(String(batch.testNumber ?? '').trim());
  batch.receiptDate = String(batch.receiptDate ?? '').trim();
  batch.expiryDate = String(batch.expiryDate ?? '').trim();
  batch.testStatus = String(batch.testStatus ?? '').trim();
  batch.testRequestDate = normalizeOptionalDate(batch.testRequestDate);
  batch.resultNotifiedDate = normalizeOptionalDate(batch.resultNotifiedDate);

  if (!state.materials.some((material) => material.id === batch.materialId)) {
    throw new RangeError('Select a registered material.');
  }
  if (!batch.lotNumber || !batch.testNumber) {
    throw new RangeError('Lot number and test number are required.');
  }
  if (!TEST_STATUSES.has(batch.testStatus)) {
    throw new RangeError('Select a valid test status.');
  }
  calendarDayNumber(batch.receiptDate);
  calendarDayNumber(batch.expiryDate);
  validateBatchDateOrder(batch);

  return {
    ...state,
    batches: state.batches.map((item) => (item.id === batchId ? batch : item)),
  };
}

function editTransactionResult(state, reason) {
  return { ok: false, state, reason };
}

export function updateTransaction(state, transactionId, changes) {
  const existing = state.transactions.find((transaction) => transaction.id === transactionId);
  if (!existing) return editTransactionResult(state, 'transaction-not-found');
  if (!Number.isInteger(changes.quantity) || changes.quantity <= 0) {
    return editTransactionResult(state, 'invalid-quantity');
  }
  try {
    calendarDayNumber(changes.date);
  } catch {
    return editTransactionResult(state, 'invalid-date');
  }

  const transactions = state.transactions.map((transaction) => transaction.id === transactionId
    ? { ...transaction, quantity: changes.quantity, date: changes.date }
    : transaction);
  if (calculateBatchBalance(existing.batchId, transactions) < 0) {
    return editTransactionResult(state, 'negative-stock');
  }
  return { ok: true, state: { ...state, transactions } };
}

export function deleteTransaction(state, transactionId) {
  const existing = state.transactions.find((transaction) => transaction.id === transactionId);
  if (!existing) return editTransactionResult(state, 'transaction-not-found');

  const transactions = state.transactions.filter((transaction) => transaction.id !== transactionId);
  if (calculateBatchBalance(existing.batchId, transactions) < 0) {
    return editTransactionResult(state, 'negative-stock');
  }
  const hasRemainingTransactions = transactions.some((transaction) => transaction.batchId === existing.batchId);
  const batches = hasRemainingTransactions
    ? state.batches
    : state.batches.filter((batch) => batch.id !== existing.batchId);
  return { ok: true, state: { ...state, transactions, batches } };
}

export function buildBatchViewModel(batch, materials, batches, transactions, today = new Date()) {
  const material = materials.find((item) => item.id === batch.materialId) ?? null;
  const balance = calculateBatchBalance(batch.id, transactions);
  const expiry = getExpiryState(batch.expiryDate, today);

  return {
    batch,
    material,
    balance,
    lotBalance: calculateLotBalance(batch.materialId, batch.lotNumber, batches, transactions),
    materialBalance: calculateMaterialBalance(batch.materialId, batches, transactions),
    expiry,
    canIssue: batch.testStatus === '적합' && expiry.state !== 'expired' && balance > 0,
  };
}

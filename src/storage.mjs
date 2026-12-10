import { SAMPLE_MATERIAL_NAMES } from './sample-data.mjs';

export const APP_STORAGE_KEY = 'rawmaterial-hub-state-v1';
const LEGACY_SAMPLE_NAME = /^가상\s*원료\s*\d{1,2}$/;

function copyState(state) {
  return JSON.parse(JSON.stringify(state));
}

function isAppState(value) {
  return value !== null
    && typeof value === 'object'
    && Array.isArray(value.materials)
    && Array.isArray(value.batches)
    && Array.isArray(value.transactions);
}

function migrateLegacySampleNames(state) {
  let changed = false;
  const materials = state.materials.map((material) => {
    const match = /^material-(\d{2})$/.exec(material.id);
    const sampleName = match ? SAMPLE_MATERIAL_NAMES[Number(match[1]) - 1] : null;
    if (!sampleName || typeof material.name !== 'string' || !LEGACY_SAMPLE_NAME.test(material.name.trim())) {
      return material;
    }
    changed = true;
    return { ...material, name: sampleName };
  });

  return changed ? { ...state, materials } : state;
}

function removeOrphanedBatches(state) {
  const batchesWithTransactions = new Set(state.transactions.map((transaction) => transaction.batchId));
  const batches = state.batches.filter((batch) => batchesWithTransactions.has(batch.id));
  return batches.length === state.batches.length ? state : { ...state, batches };
}

export function saveAppState(state, storage) {
  storage.setItem(APP_STORAGE_KEY, JSON.stringify(state));
}

export function loadAppState(storage, seedState) {
  const saved = storage.getItem(APP_STORAGE_KEY);
  if (saved !== null) {
    try {
      const parsed = JSON.parse(saved);
      if (isAppState(parsed)) {
        const migrated = removeOrphanedBatches(migrateLegacySampleNames(parsed));
        if (migrated !== parsed) saveAppState(migrated, storage);
        return migrated;
      }
    } catch {
      // Replace only this app's unreadable entry with the synthetic seed.
    }
  }

  const seededState = copyState(seedState);
  saveAppState(seededState, storage);
  return seededState;
}

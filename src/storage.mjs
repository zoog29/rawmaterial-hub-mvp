export const APP_STORAGE_KEY = 'rawmaterial-hub-state-v1';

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

export function saveAppState(state, storage) {
  storage.setItem(APP_STORAGE_KEY, JSON.stringify(state));
}

export function loadAppState(storage, seedState) {
  const saved = storage.getItem(APP_STORAGE_KEY);
  if (saved !== null) {
    try {
      const parsed = JSON.parse(saved);
      if (isAppState(parsed)) return parsed;
    } catch {
      // Replace only this app's unreadable entry with the synthetic seed.
    }
  }

  const seededState = copyState(seedState);
  saveAppState(seededState, storage);
  return seededState;
}

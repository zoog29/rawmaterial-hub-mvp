import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app.mjs', import.meta.url), 'utf8');

test('offers a template download, XLSX/CSV file selector, preview, and explicit import action', () => {
  assert.match(html, /id="import-template"[^>]*href="templates\/RawMaterial-Hub-import-template\.csv"/);
  assert.match(html, /id="import-file"[^>]*accept="\.xlsx,\.csv"/);
  assert.match(html, /id="import-preview"[^>]*aria-live="polite"/);
  assert.match(html, /id="import-submit"[^>]*disabled/);
  assert.match(app, /parseSpreadsheetFile/);
  assert.match(app, /validateImportRows/);
  assert.match(app, /applyImportRows/);
});

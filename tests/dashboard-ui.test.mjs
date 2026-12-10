import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const standalone = readFileSync(new URL('../RawMaterial-Hub-UI-Preview.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app.mjs', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

test('redirects a direct file:// open to the bundled standalone preview', () => {
  assert.match(html, /location\.protocol\s*===\s*['"]file:/);
  assert.match(html, /RawMaterial-Hub-UI-Preview\.html/);
});

test('bundles styles and app logic so the preview works when opened as a local file', () => {
  assert.match(standalone, /<style>/);
  assert.match(standalone, /#summary-materials/);
  assert.doesNotMatch(standalone, /<script[^>]+src=/);
  assert.doesNotMatch(standalone, /<link rel="stylesheet" href="styles\.css"/);
  assert.doesNotMatch(standalone, /type="module"/);
});

test('puts title actions, short summary, filters, and inventory table in the first dashboard flow', () => {
  const ids = ['overview', 'summary-grid', 'batch-stock', 'batch-toolbar', 'batch-rows', 'movement-history'];
  const positions = ids.map((id) => html.indexOf(`id="${id}"`));
  assert.ok(positions.every((position) => position >= 0), `missing dashboard IDs: ${ids.filter((id) => html.indexOf(`id="${id}"`) < 0).join(', ')}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.match(html, /id="open-inbound-dialog"/);
  assert.match(html, /id="open-outbound-dialog"/);
  assert.match(html, /id="open-import-dialog"/);
});

test('provides same-page navigation, an active section state, and a compact mobile menu', () => {
  assert.match(html, /href="#overview"/);
  assert.match(html, /href="#batch-stock"/);
  assert.match(html, /href="#movement-history"/);
  assert.match(html, /id="sidebar-toggle"/);
  assert.match(app, /IntersectionObserver/);
  assert.match(app, /aria-expanded/);
  assert.match(css, /@media\s*\(max-width:\s*900px\)/);
});

test('opens receipt, issue, and spreadsheet forms only in dialogs from their action buttons', () => {
  assert.match(html, /<dialog id="inbound-dialog"[\s\S]*?id="inbound-form"/);
  assert.match(html, /<dialog id="outbound-dialog"[\s\S]*?id="outbound-form"/);
  assert.match(html, /<dialog id="import-dialog"[\s\S]*?id="import-file"/);
  assert.match(app, /elements\.inboundDialog\.showModal/);
  assert.match(app, /elements\.outboundDialog\.showModal/);
  assert.match(app, /elements\.importDialog\.showModal/);
});

test('provides search, test-status and expiry filters before the inventory rows', () => {
  const toolbar = html.slice(html.indexOf('id="batch-toolbar"'), html.indexOf('id="batch-rows"'));
  assert.match(toolbar, /id="batch-search"/);
  assert.match(toolbar, /id="test-status-filter"/);
  assert.match(toolbar, /id="expiry-status-filter"/);
  assert.match(html, /id="batch-rows"/);
  assert.match(app, /filterBatchViews/);
});

test('renders textual status badges and a row-level detail action', () => {
  assert.match(app, /status-label/);
  assert.match(app, /textContent = batch\.testStatus/);
  assert.match(app, /textContent = '상세 수정'/);
  assert.doesNotMatch(app, /function handleBatchStatusChange/);
});

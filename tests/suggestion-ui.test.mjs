import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function inputTagById(id) {
  return html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? '';
}

test('inbound and outbound pickers use custom resizable suggestion lists', () => {
  const materialInput = inputTagById('material-search');
  const outboundInput = inputTagById('outbound-batch-search');

  assert.ok(materialInput);
  assert.ok(outboundInput);
  assert.match(materialInput, /aria-controls="material-suggestions"/);
  assert.match(materialInput, /aria-autocomplete="list"/);
  assert.ok(!materialInput.includes('list='));
  assert.match(outboundInput, /aria-controls="outbound-suggestions"/);
  assert.match(outboundInput, /aria-autocomplete="list"/);
  assert.ok(!outboundInput.includes('list='));
  assert.match(html, /id="material-suggestions"[^>]*role="listbox"/);
  assert.match(html, /id="outbound-suggestions"[^>]*role="listbox"/);
});

test('suggestion lists allow resizing and scrolling long option labels', () => {
  const menuRule = css.match(/\.suggestion-menu\s*\{[^}]*\}/s)?.[0] ?? '';

  assert.ok(menuRule);
  assert.match(menuRule, /resize:\s*both/);
  assert.match(menuRule, /overflow:\s*hidden/);
  assert.match(css, /\.suggestion-options\s*\{[^}]*overflow:\s*auto/s);
  assert.match(css, /\.suggestion-option\s*\{[^}]*white-space:\s*normal/s);
});

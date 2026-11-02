import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { uppercaseEnglishLetters } from '../src/identifier-inputs.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('uppercases English letters but preserves digits, symbols, and non-English characters', () => {
  assert.equal(uppercaseEnglishLetters('lot-010/qc_555+ab'), 'LOT-010/QC_555+AB');
  assert.equal(uppercaseEnglishLetters('원료-a1.2'), '원료-A1.2');
});

test('leaves an already uppercase identifier unchanged', () => {
  assert.equal(uppercaseEnglishLetters('LOT-010/QC_555+AB'), 'LOT-010/QC_555+AB');
});

test('explains uppercase conversion and allowed digits/symbols in both entry forms', () => {
  const notice = '로트번호·시험번호의 영문 소문자는 자동으로 대문자로 바뀝니다. 숫자와 기호는 사용할 수 있습니다.';
  assert.equal(html.split(notice).length - 1, 2);
  assert.equal((html.match(/autocapitalize="characters"/g) ?? []).length, 4);
});

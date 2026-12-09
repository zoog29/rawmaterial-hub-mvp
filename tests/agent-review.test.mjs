import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const cli = join(projectRoot, 'agent/review-import.mjs');
const header = '원료명,제조사,로트번호,시험번호,입고일,유효기간,시험 의뢰일,결과 통보일,시험 상태,입고 수량';
const validRow = 'Private Material,Private Maker,LOT-AGENT,QC-AGENT,2026-12-05,2027-12-05,,,적합,6';

function fixtureDir() {
  return mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'rawmaterial-agent-'));
}

function run(args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: projectRoot, encoding: 'utf8' });
}

test('prints the review command help without reading a workbook', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0);
  assert.match(JSON.parse(result.stdout).help, /--export-reviewed/);
  assert.match(JSON.parse(result.stdout).help, /--approved/);
});

test('agent review reports pass/fail counts without printing material or maker values', () => {
  const dir = fixtureDir();
  try {
    const source = join(dir, 'input.csv');
    writeFileSync(source, `${header}\n${validRow}`, 'utf8');
    const result = run([source]);
    assert.equal(result.status, 0);
    const report = JSON.parse(result.stdout);
    assert.equal(report.valid, true);
    assert.equal(report.rows, 1);
    assert.equal(report.errorCount, 0);
    assert.ok(!result.stdout.includes('Private Material'));
    assert.ok(!result.stdout.includes('Private Maker'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('invalid source data is reported without exporting a reviewed file', () => {
  const dir = fixtureDir();
  try {
    const source = join(dir, 'invalid.csv');
    const output = join(dir, 'reviewed.csv');
    writeFileSync(source, `${header}\nPrivate Material,Private Maker,LOT-X,QC-X,2026-02-30,2027-02-30,,,적합,2`, 'utf8');
    const result = run([source, '--export-reviewed', output, '--approved']);
    assert.equal(result.status, 1);
    assert.match(JSON.parse(result.stdout).errors[0].message, /입고일/);
    assert.ok(!result.stdout.includes('Private Material'));
    assert.throws(() => readFileSync(output));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('requires an explicit approval flag before creating reviewed CSV output', () => {
  const dir = fixtureDir();
  try {
    const source = join(dir, 'input.csv');
    const output = join(dir, 'reviewed.csv');
    writeFileSync(source, `${header}\n${validRow}`, 'utf8');
    const result = run([source, '--export-reviewed', output]);
    assert.equal(result.status, 2);
    assert.match(JSON.parse(result.stdout).error, /승인/);
    assert.throws(() => readFileSync(output));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses CSV export of formula-triggering values and does not disclose the cell contents', () => {
  const dir = fixtureDir();
  try {
    const source = join(dir, 'formula.csv');
    const output = join(dir, 'reviewed.csv');
    writeFileSync(source, [header, '=1+1,Private Maker,LOT-F,QC-F,2026-12-06,2027-12-06,,,적합,2'].join(String.fromCharCode(10)), 'utf8');
    const result = run([source, '--export-reviewed', output, '--approved']);
    assert.equal(result.status, 1);
    assert.match(JSON.parse(result.stdout).errors[0].message, /수식/);
    assert.ok(!result.stdout.includes('=1+1'));
    assert.throws(() => readFileSync(output));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('exports validated rows only to a new path and refuses overwriting an existing file', () => {
  const dir = fixtureDir();
  try {
    const source = join(dir, 'input.csv');
    const output = join(dir, 'reviewed.csv');
    writeFileSync(source, `${header}\n${validRow}`, 'utf8');
    const result = run([source, '--export-reviewed', output, '--approved']);
    assert.equal(result.status, 0);
    assert.equal(JSON.parse(result.stdout).exported, true);
    assert.match(readFileSync(output, 'utf8'), /Private Material/);
    const duplicate = run([source, '--export-reviewed', output, '--approved']);
    assert.equal(duplicate.status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

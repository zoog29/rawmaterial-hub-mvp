import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

test('builds a minimal static deployment folder with all runtime modules and template', () => {
  const output = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'rawmaterial-build-'));
  rmSync(output, { recursive: true, force: true });
  try {
    execFileSync(process.execPath, ['scripts/build-static.mjs', '--out', output], { cwd: projectRoot });
    assert.ok(statSync(join(output, 'index.html')).isFile());
    assert.ok(statSync(join(output, 'styles.css')).isFile());
    assert.ok(statSync(join(output, 'RawMaterial-Hub-UI-Preview.html')).isFile());
    assert.ok(statSync(join(output, 'slides/RawMaterial-Hub-final.html')).isFile());
    assert.ok(statSync(join(output, 'src/app.mjs')).isFile());
    assert.ok(statSync(join(output, 'src/batch-filters.mjs')).isFile());
    assert.ok(statSync(join(output, 'src/import-data.mjs')).isFile());
    assert.ok(statSync(join(output, 'templates/RawMaterial-Hub-import-template.csv')).isFile());
    assert.ok(statSync(join(output, 'examples/RawMaterial-Hub-import-sample.xlsx')).isFile());
    assert.match(readFileSync(join(output, 'index.html'), 'utf8'), /src\/app\.mjs/);
    assert.throws(() => statSync(join(output, 'tests')));
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});

test('refuses to build over the project source directory', () => {
  assert.throws(
    () => execFileSync(process.execPath, ['scripts/build-static.mjs', '--out', projectRoot], { cwd: projectRoot, stdio: 'pipe' }),
  );
});

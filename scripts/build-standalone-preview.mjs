import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const scratchRoot = process.env.TMPDIR ?? projectRoot;
const temporaryDirectory = await mkdtemp(join(scratchRoot, 'rawmaterial-standalone-'));
const bundlePath = join(temporaryDirectory, 'app-bundle.js');
const outputPath = join(projectRoot, 'RawMaterial-Hub-UI-Preview.html');

try {
  execFileSync('npm', [
    'exec', '--yes', '--package=esbuild', '--', 'esbuild',
    'src/app.mjs', '--bundle', '--format=iife', '--platform=browser',
    '--target=chrome120', `--outfile=${bundlePath}`,
  ], { cwd: projectRoot, stdio: 'inherit' });

  const [html, css, bundle] = await Promise.all([
    readFile(join(projectRoot, 'index.html'), 'utf8'),
    readFile(join(projectRoot, 'styles.css'), 'utf8'),
    readFile(bundlePath, 'utf8'),
  ]);
  const standalone = html
    .replace(/  <script id="app-bootstrap">[\s\S]*?<\/script>\n/, '')
    .replace('<link rel="stylesheet" href="styles.css">', `<style>\n${css}\n</style>`)
    .replace('  <script type="module" src="src/app.mjs"></script>\n', '')
    .replace('</body>', `  <script>\n${bundle}\n  </script>\n</body>`);

  if (standalone === html || /<script[^>]+src="src\//.test(standalone) || /<link rel="stylesheet" href="styles\.css"/.test(standalone)) {
    throw new Error('번들 변환 후에도 로컬 파일에서 차단되는 외부 모듈 참조가 남아 있습니다.');
  }
  await writeFile(outputPath, standalone, 'utf8');
  console.log(`Standalone dashboard preview created: ${outputPath}`);
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}

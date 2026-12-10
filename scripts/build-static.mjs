import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
if (outIndex < 0 || !args[outIndex + 1]) {
  console.error('사용법: node scripts/build-static.mjs --out <출력 폴더>');
  process.exit(2);
}
const output = resolve(process.cwd(), args[outIndex + 1]);
const sourceRelation = relative(output, projectRoot);
if (!sourceRelation.startsWith('..') && !isAbsolute(sourceRelation)) {
  console.error('프로젝트 폴더 또는 그 상위 폴더에는 빌드할 수 없습니다. dist 같은 하위 폴더를 지정하세요.');
  process.exit(2);
}

const runtimeFiles = [
  'index.html',
  'styles.css',
  'RawMaterial-Hub-UI-Preview.html',
  'slides/RawMaterial-Hub-final.html',
  'src/app.mjs',
  'src/batch-filters.mjs',
  'src/date-inputs.mjs',
  'src/identifier-inputs.mjs',
  'src/import-data.mjs',
  'src/inventory.mjs',
  'src/outbound-choices.mjs',
  'src/sample-data.mjs',
  'src/storage.mjs',
  'templates/RawMaterial-Hub-import-template.csv',
  'examples/RawMaterial-Hub-import-sample.xlsx',
];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of runtimeFiles) {
  const source = join(projectRoot, file);
  const info = await stat(source).catch(() => null);
  if (!info?.isFile()) throw new Error(`배포 파일이 없습니다: ${file}`);
  const destination = join(output, file);
  await mkdir(dirname(destination), { recursive: true });
  await cp(source, destination);
}

const missing = [];
for (const file of runtimeFiles) {
  try { await stat(join(output, file)); } catch { missing.push(file); }
}
if (missing.length) throw new Error(`빌드 산출물이 누락되었습니다: ${missing.join(', ')}`);
console.log(`정적 배포 파일 ${runtimeFiles.length}개를 준비했습니다: ${output}`);

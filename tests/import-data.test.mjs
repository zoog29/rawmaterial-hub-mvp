import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import {
  IMPORT_HEADERS,
  applyImportRows,
  parseCsvText,
  parseSpreadsheetFile,
  validateImportRows,
} from '../src/import-data.mjs';
import { deleteTransaction } from '../src/inventory.mjs';

const header = IMPORT_HEADERS.join(',');
const row = [
  'Alpha Raw', 'Maker One', 'LOT-900', 'QC-900', '2026-12-01', '2027-12-01',
  '2026-12-02', '2026-12-05', '적합', '12',
].join(',');
const emptyState = { materials: [], batches: [], transactions: [] };

function makeZip(files, declaredUncompressedSizes = {}) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const source = Buffer.from(content);
    const compressed = deflateRawSync(source);
    const crc = 0; // The parser validates structure, not ZIP CRC.
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(source.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(declaredUncompressedSizes[name] ?? source.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

const xlsx = makeZip({
  'xl/sharedStrings.xml': '<sst><si><t>원료명</t></si><si><t>제조사</t></si><si><t>로트번호</t></si><si><t>시험번호</t></si><si><t>입고일</t></si><si><t>유효기간</t></si><si><t>시험 의뢰일</t></si><si><t>결과 통보일</t></si><si><t>시험 상태</t></si><si><t>입고 수량</t></si><si><t>Alpha Raw</t></si><si><t>Maker One</t></si><si><t>LOT-900</t></si><si><t>QC-900</t></si><si><t>2026-12-01</t></si><si><t>2027-12-01</t></si><si><t>2026-12-02</t></si><si><t>2026-12-05</t></si><si><t>적합</t></si></sst>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1">' + IMPORT_HEADERS.map((_, i) => `<c r="${String.fromCharCode(65 + i)}1" t="s"><v>${i}</v></c>`).join('') + '</row><row r="2">' + [10, 11, 12, 13, 14, 15, 16, 17, 18].map((n, i) => `<c r="${String.fromCharCode(65 + i)}2" t="s"><v>${n}</v></c>`).join('') + '<c r="J2"><v>12</v></c></row></sheetData></worksheet>',
});

test('parses CSV headers and quoted commas, escaped quotes, BOM, and blank rows', () => {
  const parsed = parseCsvText(`\uFEFF${header}\r\n"Alpha, Raw","Maker ""One""",LOT-900,QC-900,2026-12-01,2027-12-01,,,적합,12\r\n,,,,,,,,,\r\n`);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].원료명, 'Alpha, Raw');
  assert.equal(parsed[0].제조사, 'Maker "One"');
  assert.equal(parsed[0]['입고 수량'], '12');
});

test('parses the first worksheet of a normal XLSX workbook', async () => {
  const rows = await parseSpreadsheetFile({ name: 'intake.xlsx', arrayBuffer: async () => xlsx.buffer.slice(xlsx.byteOffset, xlsx.byteOffset + xlsx.byteLength) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].원료명, 'Alpha Raw');
  assert.equal(rows[0].시험번호, 'QC-900');
  assert.equal(rows[0]['입고 수량'], '12');
});

test('parses and validates the downloadable synthetic XLSX example', async () => {
  const bytes = await readFile(new URL('../examples/RawMaterial-Hub-import-sample.xlsx', import.meta.url));
  const rows = await parseSpreadsheetFile({
    name: 'RawMaterial-Hub-import-sample.xlsx',
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].원료명, '가상 원료 샘플 A');
  assert.equal(rows[0].입고일, '2026-12-10');
  assert.equal(rows[1]['시험 상태'], '진행 중');
  assert.equal(validateImportRows(emptyState, rows).length, 2);
});

test('deleting each batch\'s last transaction removes the orphan batches so the same file can be imported again', async () => {
  const bytes = await readFile(new URL('../examples/RawMaterial-Hub-import-sample.xlsx', import.meta.url));
  const rows = await parseSpreadsheetFile({
    name: 'RawMaterial-Hub-import-sample.xlsx',
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  });
  let nextId = 0;
  let state = applyImportRows(emptyState, rows, (kind) => `${kind}-${++nextId}`).state;

  for (const transaction of [...state.transactions]) {
    const result = deleteTransaction(state, transaction.id);
    assert.equal(result.ok, true);
    state = result.state;
  }

  assert.equal(state.transactions.length, 0);
  assert.equal(state.batches.length, 0);
  assert.equal(validateImportRows(state, rows).length, 2);
});

test('rejects XLSX ZIP entries whose decompressed length differs from the central-directory claim', async () => {
  const entryName = 'xl/worksheets/sheet1.xml';
  const misleading = makeZip({ [entryName]: `<worksheet>${'x'.repeat(2048)}</worksheet>` }, { [entryName]: 1 });
  await assert.rejects(
    () => parseSpreadsheetFile({ name: 'misleading.xlsx', arrayBuffer: async () => misleading.buffer.slice(misleading.byteOffset, misleading.byteOffset + misleading.byteLength) }),
    /크기|size/,
  );
});

test('follows workbook tab order instead of choosing the lowest worksheet filename', async () => {
  const workbook = makeZip({
    'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Intake" sheetId="2" r:id="rId2"/><sheet name="Old" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>다른 시트</t></si><si><t>원료명</t></si><si><t>제조사</t></si><si><t>로트번호</t></si><si><t>시험번호</t></si><si><t>입고일</t></si><si><t>유효기간</t></si><si><t>시험 의뢰일</t></si><si><t>결과 통보일</t></si><si><t>시험 상태</t></si><si><t>입고 수량</t></si><si><t>Alpha Raw</t></si><si><t>Maker One</t></si><si><t>LOT-900</t></si><si><t>QC-900</t></si><si><t>2026-12-01</t></si><si><t>2027-12-01</t></si><si><t>적합</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>',
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData><row r="1">' + IMPORT_HEADERS.map((_, i) => `<c r="${String.fromCharCode(65 + i)}1" t="s"><v>${i + 1}</v></c>`).join('') + '</row><row r="2">' + [11, 12, 13, 14, 15, 16, 17, 18].map((n, i) => `<c r="${String.fromCharCode(65 + i)}2" t="s"><v>${n}</v></c>`).join('') + '<c r="J2"><v>12</v></c></row></sheetData></worksheet>',
  });
  const rows = await parseSpreadsheetFile({ name: 'ordered.xlsx', arrayBuffer: async () => workbook.buffer.slice(workbook.byteOffset, workbook.byteOffset + workbook.byteLength) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].원료명, 'Alpha Raw');
});

test('parses real Excel date cells into ISO calendar dates', async () => {
  const dateSheet = '<worksheet><sheetData><row r="1">'
    + IMPORT_HEADERS.map((_, i) => `<c r="${String.fromCharCode(65 + i)}1" t="s"><v>${i}</v></c>`).join('')
    + '</row><row r="2">'
    + ['<c r="A2" t="s"><v>10</v></c>', '<c r="B2" t="s"><v>11</v></c>', '<c r="C2" t="s"><v>12</v></c>', '<c r="D2" t="s"><v>13</v></c>', '<c r="E2" s="1"><v>46357</v></c>', '<c r="F2" s="1"><v>46722</v></c>', '<c r="I2" t="s"><v>18</v></c>', '<c r="J2"><v>12</v></c>'].join('')
    + '</row></sheetData></worksheet>';
  const workbook = makeZip({
    'xl/sharedStrings.xml': '<sst>' + ['원료명', '제조사', '로트번호', '시험번호', '입고일', '유효기간', '시험 의뢰일', '결과 통보일', '시험 상태', '입고 수량', 'Alpha Raw', 'Maker One', 'LOT-900', 'QC-900', '적합'].map((text) => `<si><t>${text}</t></si>`).join('') + '</sst>',
    'xl/styles.xml': '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': dateSheet,
  });
  const rows = await parseSpreadsheetFile({ name: 'dated.xlsx', arrayBuffer: async () => workbook.buffer.slice(workbook.byteOffset, workbook.byteOffset + workbook.byteLength) });
  assert.equal(rows[0].입고일, '2026-12-01');
  assert.equal(rows[0].유효기간, '2027-12-01');
});

test('imports all valid rows, reuses an existing material, and creates linked inbound batches', () => {
  const state = { materials: [{ id: 'm1', name: 'Alpha Raw', manufacturer: 'Maker One' }], batches: [], transactions: [] };
  const result = applyImportRows(state, [parseCsvText(`${header}\n${row}`)[0]], (kind) => `${kind}-new`);
  assert.equal(result.importedCount, 1);
  assert.equal(result.state.materials.length, 1);
  assert.equal(result.state.batches[0].materialId, 'm1');
  assert.equal(result.state.batches[0].lotNumber, 'LOT-900');
  assert.equal(result.state.transactions[0].quantity, 12);
  assert.equal(state.batches.length, 0);
});

test('rejects the whole import when any row is invalid and leaves original state unchanged', () => {
  const original = { materials: [], batches: [], transactions: [] };
  const rows = parseCsvText(`${header}\n${row}\nAlpha Raw,Maker One,LOT-901,QC-901,2026-02-30,2027-12-01,,,적합,4`);
  assert.throws(() => applyImportRows(original, rows, () => 'unused'), /3행/);
  assert.deepEqual(original, { materials: [], batches: [], transactions: [] });
});

test('rejects duplicate imported receipt/test keys before changing state', () => {
  const rows = parseCsvText(`${header}\n${row}\n${row}`);
  assert.throws(() => applyImportRows(emptyState, rows, () => 'unused'), /중복/);
});

test('detects duplicates despite lowercase lot and test identifiers', () => {
  const lower = ['Alpha Raw', 'Maker One', 'lot-900', 'qc-900', '2026-12-01', '2027-12-01', '', '', '적합', '12'].join(',');
  const rows = parseCsvText([header, row, lower].join('\n'));
  assert.throws(() => applyImportRows(emptyState, rows, () => 'unused'), /중복/);
});

test('rejects a spreadsheet larger than the local import safety limit', async () => {
  const file = { name: 'large.xlsx', size: 16 * 1024 * 1024, arrayBuffer: async () => { throw new Error('must not read'); } };
  await assert.rejects(() => parseSpreadsheetFile(file), /15 MB/);
});

test('rejects unknown headers and unsupported file extensions', async () => {
  assert.throws(() => parseCsvText('name,quantity\nAlpha,2'), /필수 열/);
  await assert.rejects(() => parseSpreadsheetFile({ name: 'stock.xls', arrayBuffer: async () => new ArrayBuffer(0) }), /\.xlsx 또는 UTF-8 \.csv/);
});

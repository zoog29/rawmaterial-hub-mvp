import { recordInboundReceipt } from './inventory.mjs';

export const IMPORT_HEADERS = Object.freeze([
  '원료명', '제조사', '로트번호', '시험번호', '입고일', '유효기간',
  '시험 의뢰일', '결과 통보일', '시험 상태', '입고 수량',
]);

const REQUIRED_HEADERS = IMPORT_HEADERS.filter((header) => !['시험 의뢰일', '결과 통보일'].includes(header));
const TEST_STATUSES = new Set(['의뢰 전', '진행 중', '적합', '부적합']);
const MAX_IMPORT_BYTES = 15 * 1024 * 1024;
const MAX_XLSX_ENTRY_BYTES = 40 * 1024 * 1024;
const MAX_XLSX_TOTAL_BYTES = 60 * 1024 * 1024;
const MAX_IMPORT_ROWS = 5000;

function recordsFromMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0) throw new Error('엑셀/CSV에 헤더 행이 없습니다.');
  if (matrix.length - 1 > MAX_IMPORT_ROWS) throw new Error('한 번에 최대 5,000행까지 가져올 수 있습니다. 파일을 나누어 가져오세요.');
  const headers = matrix[0].map((value) => String(value ?? '').trim());
  const positions = new Map();
  headers.forEach((header, index) => {
    if (!header) return;
    if (positions.has(header)) throw new Error(`열 이름 '${header}'이(가) 중복되었습니다.`);
    positions.set(header, index);
  });
  const missing = REQUIRED_HEADERS.filter((header) => !positions.has(header));
  if (missing.length) throw new Error(`필수 열이 없습니다: ${missing.join(', ')}`);

  return matrix.slice(1)
    .map((cells, rowIndex) => ({ cells, rowNumber: rowIndex + 2 }))
    .filter(({ cells }) => cells.some((value) => String(value ?? '').trim() !== ''))
    .map(({ cells, rowNumber }) => {
      const record = { 행: rowNumber };
      for (const header of IMPORT_HEADERS) {
        const index = positions.get(header);
        record[header] = index === undefined ? '' : String(cells[index] ?? '').trim();
      }
      return record;
    });
}

export function parseCsvText(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  const matrix = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      matrix.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('CSV의 따옴표가 닫히지 않았습니다.');
  if (field.length || row.length) {
    row.push(field);
    matrix.push(row);
  }
  return recordsFromMatrix(matrix);
}

function readUint16(view, offset) {
  if (offset + 2 > view.byteLength) throw new Error('손상된 XLSX 파일입니다.');
  return view.getUint16(offset, true);
}

function readUint32(view, offset) {
  if (offset + 4 > view.byteLength) throw new Error('손상된 XLSX 파일입니다.');
  return view.getUint32(offset, true);
}

function findEndOfCentralDirectory(view) {
  const minimum = Math.max(0, view.byteLength - 65_557);
  for (let offset = view.byteLength - 22; offset >= minimum; offset -= 1) {
    if (readUint32(view, offset) === 0x06054b50) return offset;
  }
  throw new Error('올바른 XLSX 파일이 아닙니다.');
}

async function inflateRaw(bytes, expectedSize) {
  if (typeof DecompressionStream !== 'function') throw new Error('이 브라우저는 XLSX 압축 해제를 지원하지 않습니다. 최신 Chrome 또는 Edge를 사용하세요.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_XLSX_ENTRY_BYTES || total > expectedSize) {
      await reader.cancel();
      throw new Error('XLSX 압축 해제 크기가 선언된 안전 한도를 초과했습니다. 파일이 손상되었거나 비정상적으로 압축되었을 수 있습니다.');
    }
    chunks.push(value);
  }
  if (total !== expectedSize) throw new Error('XLSX 내부 파일의 실제 크기가 ZIP 기록과 일치하지 않습니다.');
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function unzipEntries(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const endOffset = findEndOfCentralDirectory(view);
  const totalEntries = readUint16(view, endOffset + 10);
  let cursor = readUint32(view, endOffset + 16);
  const entries = new Map();
  let totalUncompressedBytes = 0;

  for (let index = 0; index < totalEntries; index += 1) {
    if (readUint32(view, cursor) !== 0x02014b50) throw new Error('손상된 XLSX 파일입니다.');
    const method = readUint16(view, cursor + 10);
    const compressedSize = readUint32(view, cursor + 20);
    const uncompressedSize = readUint32(view, cursor + 24);
    if (uncompressedSize > MAX_XLSX_ENTRY_BYTES) throw new Error('XLSX 내부 파일이 너무 큽니다. 이미지를 제거하거나 파일을 나누어 가져오세요.');
    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > MAX_XLSX_TOTAL_BYTES) throw new Error('XLSX 압축 해제 크기가 안전 한도를 넘었습니다. 파일을 나누어 가져오세요.');
    const filenameLength = readUint16(view, cursor + 28);
    const extraLength = readUint16(view, cursor + 30);
    const commentLength = readUint16(view, cursor + 32);
    const localOffset = readUint32(view, cursor + 42);
    const filename = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + filenameLength));
    if (readUint32(view, localOffset) !== 0x04034b50) throw new Error('손상된 XLSX 파일입니다.');
    const localNameLength = readUint16(view, localOffset + 26);
    const localExtraLength = readUint16(view, localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    if (dataOffset + compressedSize > bytes.length) throw new Error('손상된 XLSX 파일입니다.');
    const compressed = bytes.subarray(dataOffset, dataOffset + compressedSize);
    let content;
    if (method === 0) content = compressed;
    else if (method === 8) content = await inflateRaw(compressed, uncompressedSize);
    else throw new Error(`지원하지 않는 XLSX 압축 방식입니다: ${method}`);
    if (content.byteLength !== uncompressedSize) throw new Error('XLSX 내부 파일의 실제 크기가 ZIP 기록과 일치하지 않습니다.');
    entries.set(filename, new TextDecoder().decode(content));
    cursor += 46 + filenameLength + extraLength + commentLength;
  }
  return entries;
}

function decodeXml(value) {
  return value.replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function xmlAttribute(attributes, name) {
  const match = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes);
  return match ? decodeXml(match[1]) : '';
}

function columnIndex(reference) {
  const letters = /^[A-Z]+/i.exec(reference)?.[0]?.toUpperCase() ?? '';
  let index = 0;
  for (const letter of letters) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

function sharedStringsFromXml(xml = '') {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(([, item]) =>
    [...item.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(([, text]) => decodeXml(text)).join(''));
}

function dateStyleIndexes(xml = '') {
  const customFormats = new Map([...xml.matchAll(/<numFmt\b([^>]*)\/?\s*>/g)].map(([, attrs]) => [
    Number(xmlAttribute(attrs, 'numFmtId')),
    xmlAttribute(attrs, 'formatCode'),
  ]));
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? '';
  return [...xfs.matchAll(/<xf\b([^>]*)\/?\s*>/g)].map(([, attrs]) => {
    const id = Number(xmlAttribute(attrs, 'numFmtId'));
    const format = customFormats.get(id) ?? '';
    return (id >= 14 && id <= 22) || (id >= 45 && id <= 47)
      || /[dmy]/i.test(format.replace(/"[^"]*"|\\./g, ''));
  });
}

function excelSerialDate(value) {
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 1) return value;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function worksheetMatrix(xml, sharedStrings, dateStyles) {
  const rows = [];
  for (const [, rowXml] of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const [, attrs, body = ''] of rowXml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const index = columnIndex(xmlAttribute(attrs, 'r'));
      if (index < 0) continue;
      const type = xmlAttribute(attrs, 't');
      const style = Number(xmlAttribute(attrs, 's') || 0);
      const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
      let cell = '';
      if (type === 's') cell = sharedStrings[Number(value)] ?? '';
      else if (type === 'inlineStr') cell = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(([, text]) => decodeXml(text)).join('');
      else if (type === 'b') cell = value === '1' ? 'TRUE' : 'FALSE';
      else if (value && dateStyles[style]) cell = excelSerialDate(value);
      else cell = decodeXml(value);
      row[index] = cell;
    }
    rows.push(row);
  }
  return rows;
}

function xmlTagAttributes(xml, tagName, index = 0) {
  const start = xml.indexOf(`<${tagName}`, index);
  if (start < 0) return null;
  const end = xml.indexOf('>', start);
  return end < 0 ? null : xml.slice(start + tagName.length + 1, end);
}

function firstWorksheetPath(entries) {
  const workbookXml = entries.get('xl/workbook.xml') ?? '';
  const sheetsStart = workbookXml.indexOf('<sheets');
  const sheetsEnd = sheetsStart < 0 ? -1 : workbookXml.indexOf('>', sheetsStart);
  const firstSheet = sheetsEnd < 0 ? null : xmlTagAttributes(workbookXml, 'sheet', sheetsEnd + 1);
  const relationshipId = firstSheet ? xmlAttribute(firstSheet, 'r:id') : '';
  const relations = entries.get('xl/_rels/workbook.xml.rels') ?? '';
  let cursor = 0;
  let target = '';
  while (cursor < relations.length) {
    const attrs = xmlTagAttributes(relations, 'Relationship', cursor);
    if (!attrs) break;
    const start = relations.indexOf('<Relationship', cursor);
    cursor = relations.indexOf('>', start) + 1;
    if (xmlAttribute(attrs, 'Id') === relationshipId) {
      target = xmlAttribute(attrs, 'Target');
      break;
    }
  }
  if (!target) return null;
  const rawPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const normalized = [];
  for (const segment of rawPath.split('/')) {
    if (segment === '..') normalized.pop();
    else if (segment && segment !== '.') normalized.push(segment);
  }
  return normalized.join('/');
}

async function parseXlsxBuffer(buffer) {
  const entries = await unzipEntries(buffer);
  const sheetName = firstWorksheetPath(entries)
    ?? [...entries.keys()].filter((name) => name.startsWith('xl/worksheets/sheet') && name.endsWith('.xml')).sort()[0];
  if (!sheetName || !entries.has(sheetName)) throw new Error('XLSX 안에서 첫 번째 시트를 찾을 수 없습니다.');
  const sharedStrings = sharedStringsFromXml(entries.get('xl/sharedStrings.xml'));
  const styles = dateStyleIndexes(entries.get('xl/styles.xml'));
  return recordsFromMatrix(worksheetMatrix(entries.get(sheetName), sharedStrings, styles));
}

export async function parseSpreadsheetFile(file) {
  const name = String(file?.name ?? '').toLocaleLowerCase();
  if (!name.endsWith('.csv') && !name.endsWith('.xlsx')) {
    throw new Error('지원 형식은 .xlsx 또는 UTF-8 .csv입니다.');
  }
  if (Number(file.size) > MAX_IMPORT_BYTES) throw new Error('파일이 15 MB를 초과합니다. 15 MB 이하 파일로 나누어 가져오세요.');
  if (name.endsWith('.csv')) return parseCsvText(await file.text());
  return parseXlsxBuffer(await file.arrayBuffer());
}

function normalized(value) {
  return String(value ?? '').trim().toLocaleLowerCase();
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function batchKey(materialName, manufacturer, lot, test, receiptDate) {
  return [materialName, manufacturer, lot, test, receiptDate].map(normalized).join('\u001f');
}

export function validateImportRows(state, rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('가져올 데이터 행이 없습니다.');
  const knownKeys = new Set(state.batches.map((batch) => {
    const material = state.materials.find((item) => item.id === batch.materialId);
    return material && batchKey(material.name, material.manufacturer, batch.lotNumber, batch.testNumber, batch.receiptDate);
  }).filter(Boolean));
  const seen = new Set();
  const errors = [];
  const prepared = [];

  rows.forEach((row, index) => {
    const rowNumber = Number(row.행) || index + 2;
    const record = Object.fromEntries(IMPORT_HEADERS.map((header) => [header, String(row[header] ?? '').trim()]));
    const missing = REQUIRED_HEADERS.filter((header) => !record[header]);
    if (missing.length) errors.push(`${rowNumber}행: 필수 값 누락 (${missing.join(', ')})`);
    for (const header of ['입고일', '유효기간', '시험 의뢰일', '결과 통보일']) {
      if (record[header] && !validDate(record[header])) errors.push(`${rowNumber}행: ${header}은(는) YYYY-MM-DD 형식의 유효한 날짜여야 합니다.`);
    }
    if (record['입고일'] && record['유효기간'] && validDate(record['입고일']) && validDate(record['유효기간'])
      && record['유효기간'] < record['입고일']) errors.push(`${rowNumber}행: 유효기간은 입고일보다 빠를 수 없습니다.`);
    if (record['시험 의뢰일'] && record['결과 통보일'] && validDate(record['시험 의뢰일']) && validDate(record['결과 통보일'])
      && record['결과 통보일'] < record['시험 의뢰일']) errors.push(`${rowNumber}행: 결과 통보일은 시험 의뢰일보다 빠를 수 없습니다.`);
    if (record['시험 상태'] && !TEST_STATUSES.has(record['시험 상태'])) errors.push(`${rowNumber}행: 알 수 없는 시험 상태 '${record['시험 상태']}'입니다.`);
    if (record['입고 수량'] && !/^\d+$/.test(record['입고 수량'])) errors.push(`${rowNumber}행: 입고 수량은 양의 정수여야 합니다.`);
    if (record['입고 수량'] && (!Number.isSafeInteger(Number(record['입고 수량'])) || Number(record['입고 수량']) <= 0)) {
      errors.push(`${rowNumber}행: 입고 수량은 1 이상의 안전한 정수여야 합니다.`);
    }
    if (record.원료명 && record.제조사 && record.로트번호 && record.시험번호 && record.입고일) {
      const key = batchKey(record.원료명, record.제조사, record.로트번호, record.시험번호, record.입고일);
      if (seen.has(key) || knownKeys.has(key)) errors.push(`${rowNumber}행: 동일한 원료·제조사·로트·시험번호·입고일 조합이 중복되었습니다.`);
      seen.add(key);
    }
    prepared.push(record);
  });
  if (errors.length) {
    const error = new Error(`가져오기를 취소했습니다. ${errors.join(' ')}`);
    error.validationErrors = errors;
    throw error;
  }
  return prepared;
}

export function applyImportRows(state, rows, createId) {
  const prepared = validateImportRows(state, rows);
  let next = state;
  for (const row of prepared) {
    let material = next.materials.find((item) => normalized(item.name) === normalized(row.원료명)
      && normalized(item.manufacturer) === normalized(row.제조사));
    if (!material) {
      material = { id: createId('material'), name: row.원료명, manufacturer: row.제조사 };
      next = { ...next, materials: [...next.materials, material] };
    }
    next = recordInboundReceipt(next, {
      id: createId('batch'),
      materialId: material.id,
      lotNumber: row.로트번호,
      testNumber: row.시험번호,
      receiptDate: row.입고일,
      expiryDate: row.유효기간,
      testRequestDate: row['시험 의뢰일'] || null,
      resultNotifiedDate: row['결과 통보일'] || null,
      testStatus: row['시험 상태'],
    }, Number(row['입고 수량']), createId('transaction'));
  }
  return { state: next, importedCount: prepared.length };
}

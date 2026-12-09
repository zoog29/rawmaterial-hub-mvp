import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { createSampleData } from '../src/sample-data.mjs';
import { IMPORT_HEADERS, parseSpreadsheetFile, validateImportRows } from '../src/import-data.mjs';

function emit(value, status = 0) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
  process.exitCode = status;
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function safeError(message) {
  return String(message).replace(/'[^']*'/g, "'[값 숨김]'");
}

function findFormulaRisk(rows) {
  for (let index = 0; index < rows.length; index += 1) {
    for (const header of IMPORT_HEADERS) {
      const value = String(rows[index][header] ?? '').trimStart();
      if (['=', '+', '-', '@'].includes(value[0])) {
        return {
          row: Number(rows[index].행) || index + 2,
          message: `${Number(rows[index].행) || index + 2}행 ${header} 열에 스프레드시트 수식으로 해석될 수 있는 값이 있습니다. 텍스트로 바꾼 뒤 다시 검토하세요.`,
        };
      }
    }
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    emit({ help: '검토: node agent/review-import.mjs "./intake.xlsx" | 승인 후 출력: node agent/review-import.mjs "./intake.xlsx" --export-reviewed "./reviewed.csv" --approved' });
    return;
  }
  const inputPath = args.find((value) => !value.startsWith('--'));
  const exportIndex = args.indexOf('--export-reviewed');
  const outputPath = exportIndex >= 0 ? args[exportIndex + 1] : '';
  const approved = args.includes('--approved');
  if (!inputPath || (exportIndex >= 0 && !outputPath)) {
    emit({ error: '사용법: node agent/review-import.mjs <파일.xlsx|파일.csv> [--export-reviewed <새파일.csv> --approved]' }, 2);
    return;
  }
  if (Boolean(outputPath) !== approved) {
    emit({ error: outputPath ? '파일을 쓰려면 사용자의 명시적 승인이 필요합니다. 먼저 검증 결과를 보여 주고 승인 후 다시 실행하세요.' : '--approved는 --export-reviewed와 함께 사용해야 합니다.' }, 2);
    return;
  }

  let rows;
  try {
    const absoluteInput = resolve(inputPath);
    const bytes = await readFile(absoluteInput);
    const file = {
      name: basename(absoluteInput),
      size: bytes.byteLength,
      text: async () => new TextDecoder('utf-8').decode(bytes),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    };
    rows = await parseSpreadsheetFile(file);
  } catch (error) {
    emit({ valid: false, rows: 0, errorCount: 1, errors: [{ row: null, message: safeError(error instanceof Error ? error.message : '파일을 읽지 못했습니다.') }] }, 1);
    return;
  }

  let validatedRows;
  try {
    validatedRows = validateImportRows(createSampleData(), rows);
  } catch (error) {
    const rawErrors = Array.isArray(error.validationErrors) ? error.validationErrors : [error.message];
    const errors = rawErrors.map((message) => ({
      row: Number(/^(\d+)행:/.exec(message)?.[1]) || null,
      message: safeError(message),
    }));
    emit({ valid: false, rows: rows.length, errorCount: errors.length, errors }, 1);
    return;
  }

  const formulaRisk = findFormulaRisk(validatedRows);
  if (formulaRisk) {
    emit({ valid: false, rows: validatedRows.length, errorCount: 1, errors: [formulaRisk], exported: false }, 1);
    return;
  }

  const report = {
    valid: true,
    rows: validatedRows.length,
    errorCount: 0,
    errors: [],
    note: '중복 검사는 앱의 가상 시작 데이터 기준입니다. 브라우저에 이미 저장된 실제 항목은 앱에서 다시 확인합니다.',
  };
  if (outputPath) {
    const csv = `\uFEFF${IMPORT_HEADERS.join(',')}\r\n${validatedRows.map((row) => IMPORT_HEADERS.map((header) => csvCell(row[header])).join(',')).join('\r\n')}\r\n`;
    try {
      await writeFile(resolve(outputPath), csv, { encoding: 'utf8', flag: 'wx' });
    } catch {
      emit({ valid: true, rows: validatedRows.length, errorCount: 1, errors: [{ row: null, message: '출력하지 못했습니다. 파일이 이미 있거나 지정한 폴더를 쓸 수 없습니다.' }] }, 2);
      return;
    }
    report.exported = true;
    report.outputFile = basename(resolve(outputPath));
  } else {
    report.exported = false;
  }
  emit(report);
}

main().catch(() => emit({ valid: false, rows: 0, errorCount: 1, errors: [{ row: null, message: '검토 도구에서 오류가 발생했습니다.' }] }, 1));

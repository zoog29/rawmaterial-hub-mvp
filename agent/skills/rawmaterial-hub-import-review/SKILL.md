---
name: rawmaterial-hub-import-review
description: Use when validating RawMaterial Hub import files.
version: 0.1.0
author: Kim Wan Kyu, Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [RawMaterial Hub, Excel, Data Validation, Inventory]
---

# RawMaterial Hub Import Review

Review an Excel or UTF-8 CSV intake file locally before it is imported into the RawMaterial Hub demo. The review command reads the first worksheet or CSV on the user's machine, checks required inventory fields and date/quantity rules, and does not send file contents to a service.

## When to Use

- The user asks to check, validate, or prepare a RawMaterial Hub intake spreadsheet.
- Do not use this for unrelated Excel workbooks or for authoritative GMP/ERP records.

## Prerequisites

- Run commands from the RawMaterial Hub project root.
- Node.js 20 or later; no external packages or API credentials.
- The user provides a local file path. Never ask them to paste workbook rows or confidential values into chat.

## Procedure

1. **Review without writing**. Run `node agent/review-import.mjs "./intake.xlsx"` through `terminal`, replacing the sample path with the user's actual path. The command only reads the file and emits a small JSON report. It does not show material/manufacturer cell values.
2. **Explain the findings**. Report the valid-row count and row/field errors only. If errors exist, ask the user to fix the workbook and rerun review. Do not export a file or open the browser importer until the report is valid.
3. **Get approval before creating output**. Show the intended output path and ask the user to approve creation of a reviewed CSV. Never treat a request to inspect as permission to write.
4. **Export only after approval**. Run `node agent/review-import.mjs "./intake.xlsx" --export-reviewed "./reviewed.csv" --approved` through `terminal`, replacing both sample paths with the approved input and a new output path. The tool refuses to overwrite an existing file. Verify the output path exists and report only its path and row count.
5. **Human checkpoint in the app**. Ask the user to upload the reviewed CSV using the app's preview. The user must confirm the rows and choose `검증된 행 등록`; do not claim records were imported until the app reports success.

## Important Limits

- The agent's duplicate check compares against the demo's synthetic seed data. The browser importer independently rechecks the current browser's saved state before registration.
- The app stores records in that browser's localStorage; it does not sync or back up data.
- The review tool rejects spreadsheet-formula-like cell values before creating a CSV, so they must be converted to plain text and reviewed again.
- Do not use real company data without authorization, and do not publish reviewed workbooks or CSVs. No data is uploaded during review.
- The report is not a GMP/QC release decision; the responsible human remains accountable for source data and status.

## Verification

A successful read-only review returns JSON with `valid: true`, a row count, and `exported: false`. Export is valid only after approval and returns `exported: true`. For invalid input, confirm that the command returns `valid: false` and no output file was created.

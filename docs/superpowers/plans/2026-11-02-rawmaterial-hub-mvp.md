# RawMaterial Hub MVP Implementation Plan

> **For agentic workers:** Implement this plan task-by-task in this session. Do not commit until Kyu님 has inspected the running app in a browser and explicitly approves.

**Goal:** Build a small, working browser app that searches raw materials, records receipt/test batches and movements, calculates per-batch stock, and shows test/expiry warnings using synthetic data only.

**Architecture:** A dependency-free static web app uses HTML, CSS, and JavaScript modules. Pure inventory rules live separately from UI state; the browser stores demo data in localStorage, and Python's built-in HTTP server serves the files during development.

**Tech Stack:** HTML, CSS, vanilla JavaScript ES modules, browser localStorage, Node.js built-in test runner, Python `http.server`; no framework or third-party runtime dependencies.

**Spec:** `/home/user/.hermes/profiles/sam/cache/scratch/rawmaterial/RawMaterial-Hub-MVP.html` and the professor's implementation rubric/instructions supplied in this session.

## Global Constraints

- Preserve exactly three core functions: integrated search; receipt/test-batch stock and movements; test/expiry status and warnings.
- Use synthetic data only; seed about 10 raw material types and multiple receipt/test batches per material.
- A receipt/test batch has its own ID. Same material and supplier lot with different receipt dates or test numbers remain separate records.
- Outbound transactions reference one selected receipt/test batch; quantity is a positive integer; reject more than that batch's balance.
- Only batches with test status `적합` are selectable for outbound, as Kyu님 approved.
- Show batch-level balances and aggregate lot/material totals without merging underlying batches.
- Search by material name, lot number, or test number.
- Show test statuses `의뢰 전`, `진행 중`, `적합`, `부적합`; flag expiry within 30 days and show already-expired separately; expired batches are not eligible for outbound even if test status is `적합`.
- Do not add real Excel import, ERP integration, login/roles, official GMP recordkeeping, external messaging, or a separate approval workflow.
- Keep localStorage usage inside the application only; the Classroom implementation-result slide must not use localStorage.
- No external secrets, real company data, or credentials. Do not commit, push, or submit without Kyu님's approval.

## Review Focus

- Same material/lot with multiple test numbers: outbound from one batch must not change another batch's balance.
- Test eligibility: `의뢰 전`, `진행 중`, and `부적합` batches must not be issued; `적합` batches may be issued up to their balance.
- Quantity input: reject zero, negative, fractional, and over-balance values.
- Expiry boundaries: expired is distinct from imminent; 30 days remaining is imminent; normal dates show no warning; expired batches cannot be issued even if test status is `적합`.
- Local storage: invalid or missing saved data must not blank the app; seed or recover valid demo state without losing unrelated browser storage.

**Confirmed business rule:** Outbound is allowed only when the test status is `적합` and the batch is not expired. Expiry within 30 days warns; an expired batch is separately labeled and cannot be issued.

---

### Task 1: Define inventory domain rules and representative synthetic data

**Files:**
- Create: `src/inventory.mjs`
- Create: `src/sample-data.mjs`
- Test: `tests/inventory.test.mjs`

**Interfaces:**
- `calculateBatchBalance(batchId, transactions) -> number`
- `calculateLotBalance(materialId, lotNumber, batches, transactions) -> number`
- `calculateMaterialBalance(materialId, batches, transactions) -> number`
- `searchBatches(query, materials, batches) -> ReceiptTestBatch[]`; trim the query and match case-insensitive substrings in material name, lot number, or test number.
- `getExpiryState(expiryDate: string, today: string | Date) -> { state: "expired" | "imminent" | "normal", daysRemaining: number }`; compare calendar dates, with 0–30 days inclusive as imminent.
- `validateOutbound(batch, currentBalance, quantity, today?: string | Date) -> { ok: boolean, reason?: "test-status" | "expired" | "invalid-quantity" | "insufficient-stock" }`.
- A material is `{ id, name, manufacturer }`.
- A receipt/test batch is `{ id, materialId, lotNumber, testNumber, receiptDate, testRequestDate, resultNotifiedDate, expiryDate, testStatus }`.
- A transaction is `{ id, batchId, type, quantity, date }`, with `type` equal to `inbound` or `outbound`.

- [ ] **Step 1: Write failing domain tests** for three-key search, same-material/same-lot batch separation, batch and aggregate balances, allowed test status, integer/positive quantity rules, over-balance rejection, and expiry states at expired/15/30/normal days; assert the defined outbound reason codes for rejected cases.
- [ ] **Step 2: Run `node --test tests/inventory.test.mjs` and confirm the tests fail for missing domain functions.**
- [ ] **Step 3: Implement the pure inventory functions** in `src/inventory.mjs`; calculate balances from transactions referencing batch IDs, then aggregate by lot/material without collapsing batches.
- [ ] **Step 4: Add synthetic seed data** in `src/sample-data.mjs`: about 10 materials, several batches, at least two batches for the same material+lot with distinct dates/test numbers, statuses spanning the four requested values, and dates exercising expired/imminent/normal states.
- [ ] **Step 5: Run `node --test tests/inventory.test.mjs` and confirm all tests pass.**

### Task 2: Build local persistence and inbound/outbound entry flows

**Files:**
- Modify: `src/inventory.mjs`
- Create: `src/storage.mjs`
- Create: `src/app.mjs`
- Create: `index.html`
- Test: `tests/storage.test.mjs`, `tests/inventory.test.mjs`

**Interfaces:**
- `APP_STORAGE_KEY = "rawmaterial-hub-state-v1"`.
- `loadAppState(storage, seedState) -> AppState`; seed/recover only the app's key and preserve unrelated storage keys.
- `saveAppState(state, storage) -> void`.
- `recordInboundReceipt(state, batch, quantity, transactionId) -> AppState`; add a distinct batch plus its initial inbound transaction; throw `RangeError` for a non-positive/non-integer quantity or duplicate batch ID.
- `recordOutbound(state, batchId, quantity, transactionId, date, today = new Date()) -> { ok: true, state: AppState } | { ok: false, state: AppState, reason: "batch-not-found" | "invalid-date" | "test-status" | "expired" | "invalid-quantity" | "insufficient-stock" }`.
- `AppState` contains `materials`, `batches`, and `transactions`.
- Outbound changes state only after validation succeeds; rejected outbound returns the original state unchanged.

- [ ] **Step 1: Add failing tests** for seed/save/restore and malformed-storage recovery without touching unrelated keys; inbound must add a separate batch plus inbound transaction and reject invalid quantities/duplicate IDs; successful outbound must change only the selected batch, while rejected quantity/status/expiry creates no transaction and leaves state unchanged.
- [ ] **Step 2: Run the focused storage/domain tests and confirm the new cases fail.**
- [ ] **Step 3: Implement localStorage persistence** with a namespaced application key and graceful recovery from malformed saved JSON.
- [ ] **Step 4: Add inbound and outbound forms** for synthetic material, lot, receipt date, test number/status, expiry, movement date, and positive integer quantity; require selecting the exact eligible batch for outbound.
- [ ] **Step 5: Verify rejected outbound attempts do not create transactions** and successful outbound reduces only the selected batch.
- [ ] **Step 6: Run `node --test` and confirm all tests pass.**

### Task 3: Add integrated search, stock views, status and expiry warnings

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `src/app.mjs`
- Modify: `src/inventory.mjs`
- Test: `tests/inventory.test.mjs`

**Interface:**
- `buildBatchViewModel(batch, materials, batches, transactions, today) -> { batch, material, balance, lotBalance, materialBalance, expiry, canIssue }`; `canIssue` is true only for positive balance, `적합` test status, and non-expired batch.

- [ ] **Step 1: Add failing view/domain tests** for searching by material/lot/test number, rendering batch-specific balances and lot/material totals, and showing separate imminent/expired labels and issue eligibility.
- [ ] **Step 2: Run the tests and confirm the new cases fail.**
- [ ] **Step 3: Implement a searchable table/list** showing material, manufacturer, lot, receipt date, test number, test dates/status, expiry, batch balance, and warnings.
- [ ] **Step 4: Implement aggregate totals** by lot and material while preserving separate receipt/test rows.
- [ ] **Step 5: Implement warning labels** for `적합` test state and expiry: within 30 days is imminent, past date is expired; block outbound from expired batches regardless of test status.
- [ ] **Step 6: Run `node --test` and confirm all tests pass.**

### Task 4: Run the app in a browser and verify the acceptance cases

**Files:**
- Create: `README.md`
- Modify: `index.html`, `styles.css`, `src/app.mjs` only if browser checks expose a defect.

- [ ] **Step 1: Document the local run command** `python3 -m http.server 8000` and the URL `http://localhost:8000`.
- [ ] **Step 2: Start the local server and open the app in a real browser.**
- [ ] **Step 3: Verify search** by material name, lot number, and test number against the synthetic records.
- [ ] **Step 4: Verify batch-specific stock** with same material/lot but two receipt dates/test numbers: issue 30 from the 60-unit batch; confirm its balance becomes 30, the 40-unit batch remains 40, and the aggregate is 70.
- [ ] **Step 5: Verify over-issue and test status rules:** 100 inbound minus 30 outbound yields 70; trying 71 is rejected; non-`적합` batches cannot be issued.
- [ ] **Step 6: Verify expiry warnings and issue eligibility** for expired, 15-day, and normal dates; an expired batch must be blocked even when its test status is `적합`.
- [ ] **Step 7: Refresh the browser** and confirm app data persists; confirm no real company data or secrets are present.
- [ ] **Step 8: Run `node --test` again and report exact results.**
- [ ] **Step 9: Ask Kyu님 to inspect the running app in the browser. Do not commit until Kyu님 approves.**

### Task 5: Make material entry searchable and allow correction of mistakes

**Files:**
- Modify: `index.html`, `styles.css`, `src/app.mjs`, `src/inventory.mjs`
- Test: `tests/inventory.test.mjs`

**Interfaces:**
- `registerMaterial(state, material) -> AppState`; trim and require name/manufacturer, unique material ID, and unique case-insensitive name+manufacturer pair.
- `updateBatch(state, batchId, changes) -> AppState`; update batch metadata/test status only, validate referenced material and required dates/fields, never store or override derived issue eligibility.
- `updateTransaction(state, transactionId, { quantity, date }) -> { ok: true, state } | { ok: false, state, reason }`; preserve type and batch ID; only accept positive integer quantity and valid date; reject resulting negative batch balance without changing state.
- `deleteTransaction(state, transactionId) -> { ok: true, state } | { ok: false, state, reason }`; refuse deletion if it would make the linked batch balance negative.
- Inbound material picker is a text input backed by a datalist; exact display label resolves to a saved material ID, and a separate dialog adds new material records.
- Inline test-status selection in the stock table updates the test status; the adjacent issue state remains derived from test status, expiry, and balance.
- Batch metadata and movement history each provide edit actions; movement deletion requires confirmation.

- [x] **Step 1: Write failing domain tests** for material registration/duplicate rejection; batch metadata and test-status updates; valid transaction correction; invalid quantity/date rejection; outbound corrections/deletions that would cause negative stock; and inbound deletion guarded when outbound stock remains.
- [x] **Step 2: Run the focused tests and confirm they fail for missing domain functions.**
- [x] **Step 3: Implement the pure state transition functions** in `src/inventory.mjs`; rejected edits/deletions must return the original state unchanged.
- [x] **Step 4: Replace material selection with searchable input and add-material dialog**; resolve suggestions to IDs and allow registering then immediately selecting a new material.
- [x] **Step 5: Add inline test-status editing, batch metadata edit dialog, and movement edit/delete actions**; recompute and rerender derived issue eligibility after every accepted change.
- [x] **Step 6: Run `node --test` and syntax checks, confirm the local server responds, and confirm the browser renders the new controls.**
- [ ] **Step 7: Verify add/search/edit/delete interactions in a controllable browser session.** Current session restriction prevents automation; Kyu님 can verify through the open preview.
- [ ] **Step 8: Ask Kyu님 to inspect the browser result; do not commit until they approve.**

### Task 6: Enforce chronological order for expiry and test-result dates

**Files:**
- Modify: `index.html`, `src/app.mjs`, `src/inventory.mjs`
- Test: `tests/inventory.test.mjs`

**Rules:**
- Expiry date must be the same as or later than receipt date.
- Result-notified date must be the same as or later than test-request date when both are provided.
- Enforce the rules for new receipt/test batches and edits to existing batches; show a clear Korean validation message and use date-input minimums where available.

- [x] **Step 1: Write failing tests** for earlier expiry on receipt registration, earlier result date on batch edit, and acceptance of equal dates.
- [x] **Step 2: Run the focused tests and confirm the chronology cases fail.**
- [x] **Step 3: Add shared date-order validation** to receipt registration and batch updates.
- [x] **Step 4: Add dynamic date-input minimums and Korean feedback** to new-entry and edit forms.
- [x] **Step 5: Run `node --test`, syntax checks, and inspect the rendered UI.** Full suite passes 24/24; module syntax checks pass; local page responds HTTP 200 and displays both chronological-rule notes.
- [ ] **Step 6: Ask Kyu님 to verify both invalid-date warnings and the equal-date case in the browser before commit.**

### Task 7: Stabilize date-field typing and limit years to four digits

**Files:**
- Create: `src/date-inputs.mjs`
- Modify: `src/app.mjs`, `index.html`, `src/inventory.mjs`
- Test: `tests/date-inputs.test.mjs`, `tests/inventory.test.mjs`

**Rules:**
- While the user edits an expiry or result date, never rewrite that active input's own `min` attribute; only a source-date edit updates its dependent date's minimum.
- Every HTML date input has `max="9999-12-31"`; domain paths reject non-`YYYY-MM-DD` values, including five-digit years.

- [x] **Step 1: Add tests** proving target-date input changes do not trigger a minimum rewrite and five-digit years are rejected in batch and outbound paths.
- [x] **Step 2: Run tests and confirm the reset-prevention helper and outbound year case fail.**
- [x] **Step 3: Update linked minimums only when their source date changes, and avoid redundant assignments.**
- [x] **Step 4: Cap all date controls and validate outbound dates in the domain layer.**
- [x] **Step 5: Run the full suite, syntax checks, and inspect the refreshed browser view.** `node --test` passes 31/31; all module syntax checks pass; 10/10 date controls have a four-digit-year maximum; refreshed page shows the chronology guidance.
- [ ] **Step 6: Ask Kyu님 to manually verify entering year zero and rejecting a fifth year digit.**

### Task 8: Show newest same-day movements first

**Files:**
- Modify: `src/inventory.mjs`, `src/app.mjs`
- Test: `tests/inventory.test.mjs`

**Rule:** Sort movement history by date descending; when dates are equal, reverse their insertion order so the latest recorded transaction appears first. Never mutate the stored transaction array.

- [x] **Step 1: Add a failing test** with multiple same-day transactions and a prior-day transaction; expect newest date first and newest insertion first within the same date, preserving the input array.
- [x] **Step 2: Run the focused test and confirm the sort helper is missing.**
- [x] **Step 3: Implement and use a pure display-sort helper.**
- [x] **Step 4: Run the full suite and inspect the refreshed transaction table.** The same-day sort test passes; Kyu님 confirmed the newest same-day entry now appears at the top of that date group.

### Task 9: Normalize lot and test identifiers to uppercase English letters

**Files:**
- Create: `src/identifier-inputs.mjs`
- Modify: `index.html`, `src/app.mjs`, `src/inventory.mjs`
- Test: `tests/identifier-inputs.test.mjs`, `tests/inventory.test.mjs`

**Rules:**
- Convert English `a-z` to `A-Z` as the user types and whenever data enters or updates a batch.
- Preserve digits, punctuation/symbols, and non-English characters unchanged.
- Normalize previously saved lowercase lot/test identifiers at app startup and persist that migration.
- Show an inline note explaining the rule in both the inbound and batch-edit forms.

- [x] **Step 1: Add failing tests** for typing normalization, domain creation/edit normalization, preserving symbols/digits, and legacy-state migration.
- [x] **Step 2: Run the focused tests and confirm they fail.**
- [x] **Step 3: Implement the pure identifier helper and domain normalization.**
- [x] **Step 4: Normalize legacy state once on load; add input handlers and explanatory notes.**
- [x] **Step 5: Run the full suite, syntax checks, and inspect the rendered page.** `node --test` passes 38/38; syntax checks pass; the page shows both notes and the saved preview displays existing IDs uppercase.
- [x] **Step 6: Ask Kyu님 to verify typing mixed lowercase letters, digits, and symbols; also confirm the newest same-day entry appears on top after reloading their saved data.** Kyu님 confirmed all changes work.

### Task 10: Edit registered material names and manufacturers

**Files:**
- Modify: `src/inventory.mjs`, `src/app.mjs`, `index.html`, `styles.css`
- Test: `tests/inventory.test.mjs`

**Rules:** Allow editing material name/manufacturer from a searchable material-management list; reject blank fields and duplicate name+manufacturer pairs; preserve all batch IDs and movement history.

- [x] **Step 1: Write failing domain tests** for material edits, duplicate rejection, and unchanged batch/transaction references.
- [x] **Step 2: Run the focused test and confirm `updateMaterial` is missing.**
- [x] **Step 3: Implement the domain update and material management dialog/actions.**
- [x] **Step 4: Run the full suite and inspect rendered controls.** 43/43 tests pass; the preview renders the searchable management button, list, and edit dialog controls.
- [x] **Step 5: Ask Kyu님 to verify editing an existing material and confirm linked batches display the updated name.** Kyu님 confirmed the feature works.

### Task 11: Add searchable suggestions to outbound batch selection

**Files:**
- Create: `src/outbound-choices.mjs`
- Modify: `index.html`, `src/app.mjs`, `styles.css`
- Test: `tests/outbound-choices.test.mjs`

**Rules:** Use a text input with a native datalist so users can type/filter or choose a suggestion; suggestions represent only currently eligible receipt/test batches and preserve exact batch-level issue validation.

- [x] **Step 1: Write failing tests** for unique choice labels and resolving only an exact eligible suggestion.
- [x] **Step 2: Implement choice formatting/resolution and replace the fixed select with input+datalist.**
- [x] **Step 3: Run the full suite and inspect the rendered outbound picker.** 43/43 tests pass; the preview shows a searchable input and suggestion list, with helper logic resolving exact eligible batches.
- [x] **Step 4: Ask Kyu님 to verify typing a material/lot/test search and choosing a datalist suggestion.** Kyu님 confirmed the feature works.

## Self-review

- All three MVP functions have implementation and verification tasks.
- Same material/lot with different receipt/test batches is explicitly modeled and tested.
- Only `적합` and non-expired batches are issueable; this now reflects Kyu님's confirmed rule.
- The 100−30=70 and 71-over-balance cases remain as tests.
- No Excel import, company data, ERP, auth, GMP, external notifications, or approval workflow was added.
- Task 5 only improves data entry and correction within the same three approved functions; transaction type and linked batch stay fixed during edits, while a wrong transaction can be deleted and re-entered if stock rules allow.
- New material names and manufacturers are trimmed and duplicate pairs are rejected case-insensitively.
- Correcting or deleting transactions cannot create negative batch stock; test status remains an input, and issue eligibility remains derived.
- The implementation-result slides and demo recording happen only after the app works and Kyu님 verifies it.

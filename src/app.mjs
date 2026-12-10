import {
  buildBatchViewModel,
  calculateBatchBalance,
  deleteTransaction,
  normalizeBatchIdentifiers,
  recordInboundReceipt,
  recordOutbound,
  registerMaterial,
  searchBatches,
  sortTransactionsForDisplay,
  updateBatch,
  updateMaterial,
  updateTransaction,
} from './inventory.mjs';
import { createSampleData } from './sample-data.mjs';
import { buildOutboundChoiceLabel, filterChoiceLabels, resolveOutboundChoice } from './outbound-choices.mjs';
import { getLinkedDateMinimumUpdate } from './date-inputs.mjs';
import { uppercaseEnglishLetters } from './identifier-inputs.mjs';
import { loadAppState, saveAppState } from './storage.mjs';
import { applyImportRows, parseSpreadsheetFile, validateImportRows } from './import-data.mjs';
import { filterBatchViews } from './batch-filters.mjs';

const sampleData = createSampleData();
const loadedAppState = loadAppState(window.localStorage, sampleData);
let appState = normalizeBatchIdentifiers(loadedAppState);
if (appState !== loadedAppState) saveAppState(appState, window.localStorage);

const elements = {
  inboundForm: document.querySelector('#inbound-form'),
  outboundForm: document.querySelector('#outbound-form'),
  inboundDialog: document.querySelector('#inbound-dialog'),
  outboundDialog: document.querySelector('#outbound-dialog'),
  importDialog: document.querySelector('#import-dialog'),
  openInboundDialog: document.querySelector('#open-inbound-dialog'),
  openOutboundDialog: document.querySelector('#open-outbound-dialog'),
  openImportDialog: document.querySelector('#open-import-dialog'),
  sidebar: document.querySelector('#sidebar'),
  sidebarContent: document.querySelector('#sidebar-content'),
  sidebarToggle: document.querySelector('#sidebar-toggle'),
  materialSearch: document.querySelector('#material-search'),
  materialSuggestionField: document.querySelector('#material-suggestion-field'),
  materialSuggestionMenu: document.querySelector('#material-suggestion-menu'),
  materialSuggestions: document.querySelector('#material-suggestions'),
  materialOptions: document.querySelector('#material-options'),
  openMaterialDialog: document.querySelector('#open-material-dialog'),
  openMaterialsDialog: document.querySelector('#open-materials-dialog'),
  materialDialog: document.querySelector('#material-dialog'),
  materialForm: document.querySelector('#material-form'),
  materialDialogTitle: document.querySelector('#material-dialog-title'),
  materialSubmitButton: document.querySelector('#material-submit-button'),
  materialsDialog: document.querySelector('#materials-dialog'),
  materialsManagementSearch: document.querySelector('#materials-management-search'),
  materialsRows: document.querySelector('#materials-rows'),
  batchDialog: document.querySelector('#batch-dialog'),
  batchForm: document.querySelector('#batch-form'),
  transactionDialog: document.querySelector('#transaction-dialog'),
  transactionForm: document.querySelector('#transaction-form'),
  transactionContext: document.querySelector('#transaction-context'),
  receiptDate: document.querySelector('#receipt-date'),
  outboundDate: document.querySelector('#outbound-date'),
  outboundBatchSearch: document.querySelector('#outbound-batch-search'),
  outboundSuggestionField: document.querySelector('#outbound-suggestion-field'),
  outboundSuggestionMenu: document.querySelector('#outbound-suggestion-menu'),
  outboundSuggestions: document.querySelector('#outbound-suggestions'),
  outboundHint: document.querySelector('#outbound-hint'),
  feedback: document.querySelector('#feedback'),
  batchRows: document.querySelector('#batch-rows'),
  aggregateRows: document.querySelector('#aggregate-rows'),
  batchSearch: document.querySelector('#batch-search'),
  testStatusFilter: document.querySelector('#test-status-filter'),
  expiryStatusFilter: document.querySelector('#expiry-status-filter'),
  resetBatchFilters: document.querySelector('#reset-batch-filters'),
  searchResultsCount: document.querySelector('#search-results-count'),
  transactionRows: document.querySelector('#transaction-rows'),
  importFile: document.querySelector('#import-file'),
  importPreview: document.querySelector('#import-preview'),
  importSubmit: document.querySelector('#import-submit'),
  summaryMaterials: document.querySelector('#summary-materials'),
  summaryBatches: document.querySelector('#summary-batches'),
  summaryStock: document.querySelector('#summary-stock'),
};

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createId(prefix) {
  const suffix = globalThis.crypto?.randomUUID?.()
    ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${suffix}`;
}

function showFeedback(message, kind = 'success') {
  elements.feedback.textContent = message;
  elements.feedback.dataset.kind = kind;
}

function syncBatchDateMinimums(form, changedField = null) {
  const fieldsToSync = changedField ? [changedField] : ['receiptDate', 'testRequestDate'];
  for (const fieldName of fieldsToSync) {
    const source = form.elements.namedItem(fieldName);
    const update = getLinkedDateMinimumUpdate(fieldName, source?.value);
    if (!update) continue;
    const target = form.elements.namedItem(update.targetName);
    if (target.min !== update.min) target.min = update.min;
  }
}

function batchDateIssue(form) {
  const receiptDate = form.elements.namedItem('receiptDate').value;
  const expiryDate = form.elements.namedItem('expiryDate').value;
  if (receiptDate && expiryDate && expiryDate < receiptDate) return 'expiry-before-receipt';

  const testRequestDate = form.elements.namedItem('testRequestDate').value;
  const resultNotifiedDate = form.elements.namedItem('resultNotifiedDate').value;
  if (testRequestDate && resultNotifiedDate && resultNotifiedDate < testRequestDate) {
    return 'result-before-request';
  }
  return null;
}

function batchDateMessage(reason) {
  const messages = {
    'expiry-before-receipt': '유효기간은 입고일과 같거나 이후 날짜로 입력하세요.',
    'result-before-request': '결과 통보일은 시험 의뢰일과 같거나 이후 날짜로 입력하세요.',
  };
  return messages[reason] ?? '날짜를 확인해 주세요.';
}

function batchErrorMessage(error, fallback) {
  const reason = error instanceof Error ? error.message : '';
  if (reason === 'expiry-before-receipt' || reason === 'result-before-request') {
    return batchDateMessage(reason);
  }
  if (reason === 'Date must use YYYY-MM-DD format.') return '날짜의 연도는 네 자리로 입력하세요.';
  if (reason === 'Date must be a real calendar date.') return '실제 날짜를 입력하세요.';
  return reason || fallback;
}

function handleBatchDateInput(event) {
  const form = event.currentTarget;
  syncBatchDateMinimums(form, event.target.name);
  const issue = batchDateIssue(form);
  if (issue) {
    showFeedback(batchDateMessage(issue), 'error');
    return;
  }
  if ([batchDateMessage('expiry-before-receipt'), batchDateMessage('result-before-request')]
    .includes(elements.feedback.textContent)) {
    elements.feedback.textContent = '';
    elements.feedback.dataset.kind = 'success';
  }
}

function handleIdentifierInput(event) {
  const input = event.currentTarget;
  const selectionStart = input.selectionStart;
  const selectionEnd = input.selectionEnd;
  const normalizedValue = uppercaseEnglishLetters(input.value);
  if (normalizedValue === input.value) return;
  input.value = normalizedValue;
  if (selectionStart !== null && selectionEnd !== null) {
    input.setSelectionRange(selectionStart, selectionEnd);
  }
}

function showOutboundHint() {
  const eligibleCount = appState.batches.filter((batch) => buildBatchViewModel(
    batch, appState.materials, appState.batches, appState.transactions,
  ).canIssue).length;

  elements.outboundHint.textContent = eligibleCount
    ? `출고 가능한 입고·시험 건 ${eligibleCount}개`
    : '현재 출고 가능한 입고·시험 건이 없습니다.';
}

function createCell(row, value, className = '') {
  const cell = document.createElement('td');
  cell.textContent = value ?? '—';
  if (className) cell.className = className;
  row.append(cell);
}

function materialLabel(material) {
  return `${material.name} · ${material.manufacturer}`;
}

function resolveMaterial(value) {
  const query = String(value ?? '').trim().toLocaleLowerCase();
  const exactLabels = appState.materials.filter((material) => materialLabel(material).toLocaleLowerCase() === query);
  if (exactLabels.length === 1) return exactLabels[0];
  const exactNames = appState.materials.filter((material) => material.name.toLocaleLowerCase() === query);
  return exactNames.length === 1 ? exactNames[0] : null;
}

function createSuggestionPicker({ field, input, menu, optionsList, getOptions }) {
  let isOpen = false;
  let activeIndex = -1;
  let matches = [];
  let pointerDownInsideMenu = false;

  function close() {
    isOpen = false;
    activeIndex = -1;
    menu.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function positionMenu() {
    const bounds = field.getBoundingClientRect();
    const margin = 12;
    const spaceRight = Math.max(160, window.innerWidth - bounds.left - margin);
    const spaceLeft = Math.max(160, bounds.right - margin);
    const alignRight = spaceRight < 320 && spaceLeft > spaceRight;
    const availableWidth = Math.min(560, alignRight ? spaceLeft : spaceRight);
    menu.style.left = alignRight ? 'auto' : '0';
    menu.style.right = alignRight ? '0' : 'auto';
    menu.style.maxWidth = `${availableWidth}px`;
    menu.style.minWidth = `${Math.min(240, availableWidth)}px`;

    const spaceBelow = window.innerHeight - bounds.bottom - margin;
    const spaceAbove = bounds.top - margin;
    const placeAbove = spaceBelow < 170 && spaceAbove > spaceBelow;
    const availableHeight = Math.min(360, Math.max(100, placeAbove ? spaceAbove : spaceBelow));
    menu.style.top = placeAbove ? 'auto' : 'calc(100% + 4px)';
    menu.style.bottom = placeAbove ? 'calc(100% + 4px)' : 'auto';
    menu.style.maxHeight = `${availableHeight}px`;
    menu.style.minHeight = `${Math.min(110, availableHeight)}px`;
  }

  function updateActiveOption() {
    const options = [...optionsList.querySelectorAll('.suggestion-option')];
    options.forEach((option, index) => {
      const isActive = index === activeIndex;
      option.classList.toggle('is-active', isActive);
      option.setAttribute('aria-selected', String(isActive));
    });
    const activeOption = options[activeIndex];
    if (activeOption) {
      input.setAttribute('aria-activedescendant', activeOption.id);
      activeOption.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function selectChoice(value) {
    input.value = value;
    close();
  }

  function refresh() {
    if (!isOpen) return;
    matches = filterChoiceLabels(getOptions(), input.value);
    activeIndex = -1;
    optionsList.replaceChildren();

    if (matches.length === 0) {
      const emptyMessage = document.createElement('div');
      emptyMessage.className = 'suggestion-empty';
      emptyMessage.textContent = '검색 결과가 없습니다.';
      optionsList.append(emptyMessage);
    } else {
      matches.forEach((choice, index) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'suggestion-option';
        option.id = `${optionsList.id}-option-${index}`;
        option.dataset.choice = choice;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.tabIndex = -1;
        option.textContent = choice;
        optionsList.append(option);
      });
    }

    menu.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    positionMenu();
  }

  function open() {
    isOpen = true;
    refresh();
  }

  input.addEventListener('focus', open);
  input.addEventListener('input', () => {
    isOpen = true;
    refresh();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!isOpen) open();
      if (matches.length === 0) return;
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      activeIndex = activeIndex === -1
        ? (direction === 1 ? 0 : matches.length - 1)
        : (activeIndex + direction + matches.length) % matches.length;
      updateActiveOption();
      return;
    }
    if (event.key === 'Enter' && isOpen && activeIndex >= 0) {
      event.preventDefault();
      selectChoice(matches[activeIndex]);
    }
  });
  input.addEventListener('blur', () => {
    window.setTimeout(() => {
      if (!pointerDownInsideMenu && !field.contains(document.activeElement)) close();
    }, 0);
  });
  menu.addEventListener('pointerdown', (event) => {
    const option = event.target.closest('.suggestion-option');
    if (option) {
      event.preventDefault();
      selectChoice(option.dataset.choice);
      return;
    }
    pointerDownInsideMenu = true;
  });
  window.addEventListener('pointerup', () => {
    pointerDownInsideMenu = false;
  });
  document.addEventListener('pointerdown', (event) => {
    if (!field.contains(event.target)) close();
  }, true);
  window.addEventListener('resize', () => {
    if (isOpen) positionMenu();
  });

  return { close, refresh };
}

function renderMaterialOptions() {
  elements.materialOptions.replaceChildren();
  for (const material of appState.materials) {
    const option = document.createElement('option');
    option.value = materialLabel(material);
    elements.materialOptions.append(option);
  }
  materialSuggestionPicker.refresh();
}

function renderMaterialManagementRows(query = '') {
  const normalizedQuery = String(query ?? '').trim().toLocaleLowerCase();
  const matches = appState.materials.filter((material) => [material.name, material.manufacturer]
    .some((value) => value.toLocaleLowerCase().includes(normalizedQuery)));
  const fragment = document.createDocumentFragment();

  for (const material of matches) {
    const row = document.createElement('tr');
    createCell(row, material.name);
    createCell(row, material.manufacturer);
    const actionCell = document.createElement('td');
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'button button-secondary button-small';
    editButton.dataset.action = 'edit-material';
    editButton.dataset.materialId = material.id;
    editButton.textContent = '수정';
    actionCell.append(editButton);
    row.append(actionCell);
    fragment.append(row);
  }

  if (matches.length === 0) {
    appendEmptyRow(elements.materialsRows, 3, '검색 결과가 없습니다.');
    return;
  }
  elements.materialsRows.replaceChildren(fragment);
}

function currentEligibleBatchViews() {
  return appState.batches.map((batch) => buildBatchViewModel(
    batch, appState.materials, appState.batches, appState.transactions,
  )).filter((view) => view.canIssue);
}

const materialSuggestionPicker = createSuggestionPicker({
  field: elements.materialSuggestionField,
  input: elements.materialSearch,
  menu: elements.materialSuggestionMenu,
  optionsList: elements.materialSuggestions,
  getOptions: () => appState.materials.map(materialLabel),
});

const outboundSuggestionPicker = createSuggestionPicker({
  field: elements.outboundSuggestionField,
  input: elements.outboundBatchSearch,
  menu: elements.outboundSuggestionMenu,
  optionsList: elements.outboundSuggestions,
  getOptions: () => currentEligibleBatchViews().map(buildOutboundChoiceLabel),
});

function renderOutboundOptions() {
  outboundSuggestionPicker.refresh();
}

function appendEmptyRow(container, colspan, message) {
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.colSpan = colspan;
  cell.className = 'empty-row';
  cell.textContent = message;
  row.append(cell);
  container.replaceChildren(row);
}

function currentBatchViews() {
  const views = searchBatches(elements.batchSearch.value, appState.materials, appState.batches)
    .map((batch) => buildBatchViewModel(batch, appState.materials, appState.batches, appState.transactions));
  return filterBatchViews(views, {
    testStatus: elements.testStatusFilter.value,
    expiryStatus: elements.expiryStatusFilter.value,
  });
}

function renderBatchRows() {
  const views = currentBatchViews();
  const fragment = document.createDocumentFragment();
  elements.searchResultsCount.textContent = `검색 결과 ${views.length}건`;

  if (views.length === 0) {
    appendEmptyRow(elements.batchRows, 10, '검색 조건에 맞는 입고·시험 건이 없습니다.');
    return views;
  }

  for (const view of views) {
    const { batch, material, balance, expiry, canIssue } = view;
    const row = document.createElement('tr');

    const materialCell = document.createElement('td');
    const materialName = document.createElement('span');
    materialName.className = 'material-name';
    materialName.textContent = material?.name ?? '알 수 없는 원료';
    const manufacturer = document.createElement('small');
    manufacturer.className = 'table-subline';
    manufacturer.textContent = material?.manufacturer ?? '제조사 정보 없음';
    materialCell.append(materialName, manufacturer);
    row.append(materialCell);

    createCell(row, batch.lotNumber);
    createCell(row, batch.testNumber);
    createCell(row, batch.receiptDate);

    const scheduleCell = document.createElement('td');
    scheduleCell.className = 'schedule-cell';
    for (const [label, value] of [['의뢰', batch.testRequestDate], ['결과', batch.resultNotifiedDate]]) {
      const line = document.createElement('span');
      line.textContent = `${label} · ${value || '—'}`;
      scheduleCell.append(line);
    }
    row.append(scheduleCell);

    const statusCell = document.createElement('td');
    const statusBadge = document.createElement('span');
    statusBadge.className = 'status-badge status-label';
    statusBadge.dataset.status = batch.testStatus;
    statusBadge.textContent = batch.testStatus;
    statusCell.append(statusBadge);
    row.append(statusCell);

    const expiryCell = document.createElement('td');
    expiryCell.className = 'expiry-cell';
    const expiryDate = document.createElement('span');
    expiryDate.textContent = batch.expiryDate;
    const warningText = expiry.state === 'expired'
      ? '만료'
      : expiry.state === 'imminent'
        ? `임박 · ${expiry.daysRemaining}일`
        : '정상';
    const warning = document.createElement('span');
    warning.className = `warning-label warning-${expiry.state}`;
    warning.textContent = warningText;
    expiryCell.append(expiryDate, warning);
    row.append(expiryCell);

    createCell(row, `${balance}개`, 'numeric stock-amount');
    const availability = expiry.state === 'expired'
      ? '만료로 출고 차단'
      : batch.testStatus !== '적합'
        ? '시험 적합 전 출고 차단'
        : balance <= 0
          ? '재고 없음'
          : canIssue ? '출고 가능' : '출고 불가';
    createCell(row, availability, canIssue ? 'outbound-available' : 'outbound-blocked');

    const actions = document.createElement('td');
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'button button-secondary button-small';
    editButton.dataset.action = 'edit-batch';
    editButton.dataset.batchId = batch.id;
    editButton.textContent = '상세 수정';
    actions.append(editButton);
    row.append(actions);
    fragment.append(row);
  }

  elements.batchRows.replaceChildren(fragment);
  return views;
}

function renderAggregateRows(views) {
  const groups = new Map();
  for (const view of views) {
    const { batch, material, lotBalance } = view;
    const key = `${batch.materialId}::${batch.lotNumber}`;
    if (!groups.has(key)) groups.set(key, { batch, material, lotBalance });
  }

  const fragment = document.createDocumentFragment();
  for (const group of groups.values()) {
    const row = document.createElement('tr');
    createCell(row, group.material?.name ?? '알 수 없는 원료');
    createCell(row, group.material?.manufacturer ?? '—');
    createCell(row, group.batch.lotNumber);
    createCell(row, String(group.lotBalance), 'numeric');
    fragment.append(row);
  }

  if (groups.size === 0) {
    appendEmptyRow(elements.aggregateRows, 4, '표시할 로트 합계가 없습니다.');
    return;
  }
  elements.aggregateRows.replaceChildren(fragment);
}

function renderTransactionRows() {
  const materialById = new Map(appState.materials.map((material) => [material.id, material]));
  const batchById = new Map(appState.batches.map((batch) => [batch.id, batch]));
  const fragment = document.createDocumentFragment();
  const sorted = sortTransactionsForDisplay(appState.transactions);

  for (const transaction of sorted) {
    const batch = batchById.get(transaction.batchId);
    const material = batch ? materialById.get(batch.materialId) : null;
    const row = document.createElement('tr');
    createCell(row, transaction.date);
    createCell(row, transaction.type === 'inbound' ? '입고' : '출고');
    createCell(row, material?.name ?? '알 수 없는 원료');
    createCell(row, batch?.lotNumber ?? '—');
    createCell(row, batch?.testNumber ?? '—');
    createCell(row, `${transaction.type === 'inbound' ? '+' : '−'}${transaction.quantity}`, 'numeric');
    const actions = document.createElement('td');
    const buttonGroup = document.createElement('div');
    buttonGroup.className = 'row-actions';
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'button button-secondary button-small';
    editButton.dataset.action = 'edit-transaction';
    editButton.dataset.transactionId = transaction.id;
    editButton.textContent = '수정';
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'button button-danger button-small';
    deleteButton.dataset.action = 'delete-transaction';
    deleteButton.dataset.transactionId = transaction.id;
    deleteButton.textContent = '삭제';
    buttonGroup.append(editButton, deleteButton);
    actions.append(buttonGroup);
    row.append(actions);
    fragment.append(row);
  }

  if (sorted.length === 0) {
    appendEmptyRow(elements.transactionRows, 7, '등록된 입출고 내역이 없습니다.');
    return;
  }
  elements.transactionRows.replaceChildren(fragment);
}

function render() {
  const totalStock = appState.batches.reduce(
    (total, batch) => total + calculateBatchBalance(batch.id, appState.transactions),
    0,
  );
  elements.summaryMaterials.textContent = String(appState.materials.length);
  elements.summaryBatches.textContent = String(appState.batches.length);
  elements.summaryStock.textContent = `${totalStock}개`;
  renderMaterialOptions();
  renderMaterialManagementRows(elements.materialsManagementSearch.value);
  renderOutboundOptions();
  const visibleViews = renderBatchRows();
  renderAggregateRows(visibleViews);
  renderTransactionRows();
  showOutboundHint();
}

let pendingImportRows = null;

function resetImportPreview(message = '파일을 선택하면 등록 전 미리보기와 검증 결과가 표시됩니다.') {
  pendingImportRows = null;
  elements.importSubmit.disabled = true;
  elements.importPreview.textContent = message;
}

function renderImportPreview(rows) {
  validateImportRows(appState, rows);
  pendingImportRows = rows;
  elements.importSubmit.disabled = false;
  const summary = document.createElement('p');
  summary.className = 'import-success';
  summary.textContent = `검증 완료 · ${rows.length}개 행을 등록할 수 있습니다. 아래는 미리보기입니다.`;
  const table = document.createElement('table');
  table.className = 'import-preview-table';
  const headers = ['원료명', '로트번호', '시험번호', '입고일', '입고 수량'];
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const label of headers) {
    const cell = document.createElement('th');
    cell.textContent = label;
    headerRow.append(cell);
  }
  head.append(headerRow);
  const body = document.createElement('tbody');
  for (const row of rows.slice(0, 5)) {
    const tableRow = document.createElement('tr');
    for (const key of headers) {
      const cell = document.createElement('td');
      cell.textContent = row[key] ?? '';
      tableRow.append(cell);
    }
    body.append(tableRow);
  }
  table.append(head, body);
  const container = document.createElement('div');
  container.className = 'table-wrap import-preview-wrap';
  container.append(table);
  elements.importPreview.replaceChildren(summary, container);
}

async function handleImportFileChange() {
  resetImportPreview('파일을 읽고 검증하는 중입니다…');
  const file = elements.importFile.files?.[0];
  if (!file) {
    resetImportPreview();
    return;
  }
  try {
    const rows = await parseSpreadsheetFile(file);
    renderImportPreview(rows);
  } catch (error) {
    resetImportPreview(error instanceof Error ? error.message : '파일을 읽지 못했습니다.');
  }
}

function handleImportSubmit() {
  if (!pendingImportRows) return;
  try {
    const { state, importedCount } = applyImportRows(appState, pendingImportRows, createId);
    appState = state;
    saveAppState(appState, window.localStorage);
    render();
    elements.importFile.value = '';
    resetImportPreview(`${importedCount}개 입고·시험 건을 등록했습니다. 원료 재고와 거래 내역에 반영했습니다.`);
    showFeedback(`${importedCount}개 입고·시험 건을 엑셀에서 등록했습니다.`);
  } catch (error) {
    resetImportPreview(error instanceof Error ? error.message : '가져오기에 실패했습니다.');
  }
}

function resetInboundForm() {
  elements.inboundForm.reset();
  elements.receiptDate.value = localDateString();
  syncBatchDateMinimums(elements.inboundForm);
  materialSuggestionPicker.close();
}

function handleInboundSubmit(event) {
  event.preventDefault();
  const formData = new FormData(elements.inboundForm);
  const material = resolveMaterial(formData.get('materialChoice'));
  if (!material) {
    showFeedback('원료 목록에서 선택하거나 새 원료로 등록하세요.', 'error');
    return;
  }
  const batch = {
    id: createId('batch'),
    materialId: material.id,
    lotNumber: String(formData.get('lotNumber')).trim(),
    testNumber: String(formData.get('testNumber')).trim(),
    receiptDate: String(formData.get('receiptDate')),
    testRequestDate: String(formData.get('testRequestDate') || '') || null,
    resultNotifiedDate: String(formData.get('resultNotifiedDate') || '') || null,
    expiryDate: String(formData.get('expiryDate')),
    testStatus: String(formData.get('testStatus')),
  };
  const quantity = Number(formData.get('quantity'));

  try {
    appState = recordInboundReceipt(appState, batch, quantity, createId('transaction'));
    saveAppState(appState, window.localStorage);
    render();
    elements.inboundDialog.close();
    resetInboundForm();
    showFeedback(`${batch.testNumber} 입고·시험 건을 등록했습니다.`);
  } catch (error) {
    showFeedback(batchErrorMessage(error, '입고를 등록하지 못했습니다.'), 'error');
  }
}

function outboundMessage(reason) {
  const messages = {
    'batch-not-found': '선택한 입고·시험 건을 찾을 수 없습니다.',
    'invalid-date': '날짜의 연도는 네 자리로 입력하고 올바른 날짜인지 확인하세요.',
    'test-status': '시험 상태가 적합인 건만 출고할 수 있습니다.',
    expired: '유효기간이 지난 건은 출고할 수 없습니다.',
    'invalid-quantity': '출고 수량은 1 이상의 정수로 입력하세요.',
    'insufficient-stock': '출고 수량이 선택한 건의 잔여 재고보다 많습니다.',
  };
  return messages[reason] ?? '출고를 등록하지 못했습니다.';
}

function handleOutboundSubmit(event) {
  event.preventDefault();
  const formData = new FormData(elements.outboundForm);
  const batchId = resolveOutboundChoice(
    String(formData.get('batchChoice') ?? ''),
    currentEligibleBatchViews(),
  );
  if (!batchId) {
    showFeedback('검색 결과 목록에서 출고할 입고·시험 건을 선택하세요.', 'error');
    return;
  }
  const result = recordOutbound(
    appState,
    batchId,
    Number(formData.get('quantity')),
    createId('transaction'),
    String(formData.get('date')),
  );

  if (!result.ok) {
    showFeedback(outboundMessage(result.reason), 'error');
    return;
  }

  appState = result.state;
  saveAppState(appState, window.localStorage);
  render();
  elements.outboundDialog.close();
  elements.outboundForm.reset();
  elements.outboundDate.value = localDateString();
  outboundSuggestionPicker.close();
  showFeedback('선택한 입고·시험 건에서 출고했습니다.');
}

function openMaterialAddDialog() {
  elements.materialForm.reset();
  elements.materialForm.elements.namedItem('materialId').value = '';
  elements.materialDialogTitle.textContent = '새 원료 추가';
  elements.materialSubmitButton.textContent = '원료 추가';
  elements.materialDialog.showModal();
}

function openMaterialsDialog() {
  elements.materialsManagementSearch.value = '';
  renderMaterialManagementRows('');
  elements.materialsDialog.showModal();
}

function openMaterialEditor(materialId) {
  const material = appState.materials.find((item) => item.id === materialId);
  if (!material) return;

  const wasSelected = resolveMaterial(elements.materialSearch.value)?.id === materialId;
  const form = elements.materialForm.elements;
  form.namedItem('materialId').value = material.id;
  form.namedItem('name').value = material.name;
  form.namedItem('manufacturer').value = material.manufacturer;
  elements.materialDialogTitle.textContent = '원료 정보 수정';
  elements.materialSubmitButton.textContent = '변경 저장';
  elements.materialsDialog.close();
  elements.materialDialog.showModal();
  elements.materialForm.dataset.wasSelected = String(wasSelected);
}

function handleMaterialSubmit(event) {
  event.preventDefault();
  const formData = new FormData(elements.materialForm);
  const materialId = String(formData.get('materialId') || '');
  const wasSelected = elements.materialForm.dataset.wasSelected === 'true';
  const changes = {
    name: String(formData.get('name')),
    manufacturer: String(formData.get('manufacturer')),
  };

  try {
    if (materialId) {
      appState = updateMaterial(appState, materialId, changes);
    } else {
      appState = registerMaterial(appState, { id: createId('material'), ...changes });
    }
    const savedMaterial = appState.materials.find((material) => material.id === materialId)
      ?? appState.materials.at(-1);
    saveAppState(appState, window.localStorage);
    render();
    elements.materialForm.reset();
    delete elements.materialForm.dataset.wasSelected;
    elements.materialDialog.close();
    if (!materialId || wasSelected) elements.materialSearch.value = materialLabel(savedMaterial);
    showFeedback(materialId ? '원료 정보를 변경했습니다.' : `${savedMaterial.name} 원료를 목록에 추가했습니다.`);
  } catch (error) {
    showFeedback(error instanceof Error ? error.message : '원료 정보를 저장하지 못했습니다.', 'error');
  }
}

function handleMaterialAction(event) {
  const button = event.target.closest('button[data-action="edit-material"]');
  if (button) openMaterialEditor(button.dataset.materialId);
}

function openBatchEditor(batchId) {
  const batch = appState.batches.find((item) => item.id === batchId);
  if (!batch) return;
  const form = elements.batchForm.elements;
  form.namedItem('batchId').value = batch.id;
  form.namedItem('materialChoice').value = materialLabel(
    appState.materials.find((material) => material.id === batch.materialId) ?? { name: '', manufacturer: '' },
  );
  for (const field of ['lotNumber', 'testNumber', 'receiptDate', 'testRequestDate', 'resultNotifiedDate', 'expiryDate', 'testStatus']) {
    form.namedItem(field).value = batch[field] ?? '';
  }
  syncBatchDateMinimums(elements.batchForm);
  elements.batchDialog.showModal();
}

function handleBatchSubmit(event) {
  event.preventDefault();
  const formData = new FormData(elements.batchForm);
  const material = resolveMaterial(formData.get('materialChoice'));
  if (!material) {
    showFeedback('원료 목록에서 선택하거나 새 원료로 등록하세요.', 'error');
    return;
  }
  const changes = {
    materialId: material.id,
    lotNumber: String(formData.get('lotNumber')),
    testNumber: String(formData.get('testNumber')),
    receiptDate: String(formData.get('receiptDate')),
    testRequestDate: String(formData.get('testRequestDate') || ''),
    resultNotifiedDate: String(formData.get('resultNotifiedDate') || ''),
    expiryDate: String(formData.get('expiryDate')),
    testStatus: String(formData.get('testStatus')),
  };
  try {
    appState = updateBatch(appState, String(formData.get('batchId')), changes);
    saveAppState(appState, window.localStorage);
    render();
    elements.batchDialog.close();
    showFeedback('입고·시험 건 정보를 변경했습니다. 출고 상태와 재고 합계를 다시 계산했습니다.');
  } catch (error) {
    showFeedback(batchErrorMessage(error, '입고·시험 건을 변경하지 못했습니다.'), 'error');
  }
}

function openTransactionEditor(transactionId) {
  const transaction = appState.transactions.find((item) => item.id === transactionId);
  if (!transaction) return;
  const batch = appState.batches.find((item) => item.id === transaction.batchId);
  const material = appState.materials.find((item) => item.id === batch?.materialId);
  elements.transactionForm.elements.namedItem('transactionId').value = transaction.id;
  elements.transactionForm.elements.namedItem('date').value = transaction.date;
  elements.transactionForm.elements.namedItem('quantity').value = String(transaction.quantity);
  elements.transactionContext.textContent = `${transaction.type === 'inbound' ? '입고' : '출고'} · ${material?.name ?? '원료'} · ${batch?.lotNumber ?? '로트'} · ${batch?.testNumber ?? '시험번호'}`;
  elements.transactionDialog.showModal();
}

function handleTransactionSubmit(event) {
  event.preventDefault();
  const formData = new FormData(elements.transactionForm);
  const result = updateTransaction(appState, String(formData.get('transactionId')), {
    date: String(formData.get('date')),
    quantity: Number(formData.get('quantity')),
  });
  if (!result.ok) {
    const messages = {
      'transaction-not-found': '거래 내역을 찾을 수 없습니다.',
      'invalid-quantity': '수량은 1 이상의 정수로 입력하세요.',
      'invalid-date': '날짜의 연도는 네 자리로 입력하고 올바른 날짜인지 확인하세요.',
      'negative-stock': '이 변경으로 재고가 음수가 되어 저장하지 않았습니다.',
    };
    showFeedback(messages[result.reason] ?? '거래 내역을 변경하지 못했습니다.', 'error');
    return;
  }
  appState = result.state;
  saveAppState(appState, window.localStorage);
  render();
  elements.transactionDialog.close();
  showFeedback('입출고 내역을 변경하고 재고를 다시 계산했습니다.');
}

function handleTransactionAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, transactionId } = button.dataset;
  if (action === 'edit-transaction') {
    openTransactionEditor(transactionId);
    return;
  }
  if (action !== 'delete-transaction') return;

  const transaction = appState.transactions.find((item) => item.id === transactionId);
  const label = transaction?.type === 'inbound' ? '입고' : '출고';
  if (!window.confirm(`이 ${label} 내역을 삭제할까요? 연결된 재고를 다시 계산합니다. 해당 건의 마지막 거래라면 입고·시험 건도 함께 삭제됩니다.`)) return;
  const result = deleteTransaction(appState, transactionId);
  if (!result.ok) {
    showFeedback(result.reason === 'negative-stock'
      ? '이 입고를 삭제하면 재고가 음수가 되어 삭제하지 않았습니다.'
      : '거래 내역을 찾을 수 없습니다.', 'error');
    return;
  }
  appState = result.state;
  saveAppState(appState, window.localStorage);
  render();
  showFeedback(`${label} 내역을 삭제하고 재고를 다시 계산했습니다.`);
}

function handleBatchAction(event) {
  const button = event.target.closest('button[data-action="edit-batch"]');
  if (button) openBatchEditor(button.dataset.batchId);
}

function refreshBatchResults() {
  const visibleViews = renderBatchRows();
  renderAggregateRows(visibleViews);
}

function setSidebarExpanded(expanded) {
  elements.sidebar.classList.toggle('is-expanded', expanded);
  elements.sidebarToggle.setAttribute('aria-expanded', String(expanded));
}

function initializeSectionNavigation() {
  const sections = ['overview', 'batch-stock', 'movement-history']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  const links = [...document.querySelectorAll('[data-nav-section]')];
  const setActive = (id) => {
    for (const link of links) {
      const active = link.dataset.navSection === id;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };

  for (const link of links) link.addEventListener('click', () => setSidebarExpanded(false));
  if (typeof IntersectionObserver !== 'function') return;
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting)
      .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top)[0];
    if (visible) setActive(visible.target.id);
  }, { rootMargin: '-15% 0px -70% 0px', threshold: 0 });
  for (const section of sections) observer.observe(section);
}

for (const closeButton of document.querySelectorAll('[data-close-dialog]')) {
  closeButton.addEventListener('click', () => closeButton.closest('dialog').close());
}

for (const form of [elements.inboundForm, elements.batchForm]) {
  for (const fieldName of ['lotNumber', 'testNumber']) {
    form.elements.namedItem(fieldName).addEventListener('input', handleIdentifierInput);
  }
}

elements.openMaterialDialog.addEventListener('click', openMaterialAddDialog);
elements.openMaterialsDialog.addEventListener('click', openMaterialsDialog);
elements.openInboundDialog.addEventListener('click', () => elements.inboundDialog.showModal());
elements.openOutboundDialog.addEventListener('click', () => elements.outboundDialog.showModal());
elements.openImportDialog.addEventListener('click', () => elements.importDialog.showModal());
elements.sidebarToggle.addEventListener('click', () => {
  setSidebarExpanded(elements.sidebarToggle.getAttribute('aria-expanded') !== 'true');
});
elements.sidebarContent.addEventListener('click', (event) => {
  const action = event.target.closest('button[data-open-dialog]');
  if (!action) return;
  const dialog = {
    inbound: elements.inboundDialog,
    outbound: elements.outboundDialog,
    import: elements.importDialog,
  }[action.dataset.openDialog];
  if (dialog) dialog.showModal();
  setSidebarExpanded(false);
});
initializeSectionNavigation();
elements.materialsManagementSearch.addEventListener('input', () => {
  renderMaterialManagementRows(elements.materialsManagementSearch.value);
});
elements.materialsRows.addEventListener('click', handleMaterialAction);
elements.materialForm.addEventListener('submit', handleMaterialSubmit);
elements.batchForm.addEventListener('submit', handleBatchSubmit);
elements.batchRows.addEventListener('click', handleBatchAction);
elements.transactionForm.addEventListener('submit', handleTransactionSubmit);
elements.transactionRows.addEventListener('click', handleTransactionAction);
elements.inboundForm.addEventListener('input', handleBatchDateInput);
elements.inboundForm.addEventListener('change', handleBatchDateInput);
elements.batchForm.addEventListener('input', handleBatchDateInput);
elements.batchForm.addEventListener('change', handleBatchDateInput);
syncBatchDateMinimums(elements.batchForm);

elements.batchSearch.addEventListener('input', refreshBatchResults);
elements.testStatusFilter.addEventListener('change', refreshBatchResults);
elements.expiryStatusFilter.addEventListener('change', refreshBatchResults);
elements.resetBatchFilters.addEventListener('click', () => {
  elements.batchSearch.value = '';
  elements.testStatusFilter.value = 'all';
  elements.expiryStatusFilter.value = 'all';
  refreshBatchResults();
});

const today = localDateString();
elements.receiptDate.value = today;
elements.outboundDate.value = today;
syncBatchDateMinimums(elements.inboundForm);
elements.inboundForm.addEventListener('submit', handleInboundSubmit);
elements.outboundForm.addEventListener('submit', handleOutboundSubmit);
elements.importFile.addEventListener('change', handleImportFileChange);
elements.importSubmit.addEventListener('click', handleImportSubmit);
render();

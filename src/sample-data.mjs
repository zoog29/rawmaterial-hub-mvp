function dateAtOffset(baseDate, dayOffset) {
  const date = baseDate instanceof Date
    ? new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate())
    : new Date(`${baseDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Base date must be valid.');
  }

  date.setDate(date.getDate() + dayOffset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const SAMPLE_MATERIAL_NAMES = Object.freeze([
  'Alpha Raw',
  'Beta Raw',
  'Gamma Raw',
  'Delta Raw',
  'Epsilon Raw',
  'Zeta Raw',
  'Eta Raw',
  'Theta Raw',
  'Iota Raw',
  'Kappa Raw',
]);

function makeBatch(today, details) {
  return {
    id: details.id,
    materialId: details.materialId,
    lotNumber: details.lotNumber,
    testNumber: details.testNumber,
    receiptDate: dateAtOffset(today, details.receiptOffset),
    testRequestDate: dateAtOffset(today, details.requestOffset),
    resultNotifiedDate: details.resultOffset === null ? null : dateAtOffset(today, details.resultOffset),
    expiryDate: dateAtOffset(today, details.expiryOffset),
    testStatus: details.testStatus,
  };
}

export function createSampleData(today = new Date()) {
  const materials = Array.from({ length: 10 }, (_, index) => {
    const number = String(index + 1).padStart(2, '0');
    return {
      id: `material-${number}`,
      name: SAMPLE_MATERIAL_NAMES[index],
      manufacturer: `가상 제조사 ${number}`,
    };
  });

  const batches = [
    makeBatch(today, { id: 'batch-001', materialId: 'material-01', lotNumber: 'LOT-A100', testNumber: 'QC-101', receiptOffset: -210, requestOffset: -208, resultOffset: -200, expiryOffset: 15, testStatus: '적합' }),
    makeBatch(today, { id: 'batch-002', materialId: 'material-01', lotNumber: 'LOT-A100', testNumber: 'QC-148', receiptOffset: -202, requestOffset: -200, resultOffset: -195, expiryOffset: 90, testStatus: '적합' }),
    makeBatch(today, { id: 'batch-003', materialId: 'material-02', lotNumber: 'LOT-B200', testNumber: 'QC-202', receiptOffset: -180, requestOffset: -178, resultOffset: -170, expiryOffset: -1, testStatus: '적합' }),
    makeBatch(today, { id: 'batch-004', materialId: 'material-03', lotNumber: 'LOT-C300', testNumber: 'QC-303', receiptOffset: -120, requestOffset: -118, resultOffset: null, expiryOffset: 60, testStatus: '의뢰 전' }),
    makeBatch(today, { id: 'batch-005', materialId: 'material-04', lotNumber: 'LOT-D400', testNumber: 'QC-404', receiptOffset: -90, requestOffset: -88, resultOffset: null, expiryOffset: 90, testStatus: '진행 중' }),
    makeBatch(today, { id: 'batch-006', materialId: 'material-05', lotNumber: 'LOT-E500', testNumber: 'QC-505', receiptOffset: -70, requestOffset: -68, resultOffset: -60, expiryOffset: 120, testStatus: '부적합' }),
    makeBatch(today, { id: 'batch-007', materialId: 'material-06', lotNumber: 'LOT-F600', testNumber: 'QC-606', receiptOffset: -60, requestOffset: -58, resultOffset: -52, expiryOffset: 120, testStatus: '적합' }),
    makeBatch(today, { id: 'batch-008', materialId: 'material-07', lotNumber: 'LOT-G700', testNumber: 'QC-707', receiptOffset: -50, requestOffset: -48, resultOffset: -42, expiryOffset: 150, testStatus: '적합' }),
    makeBatch(today, { id: 'batch-009', materialId: 'material-08', lotNumber: 'LOT-H800', testNumber: 'QC-808', receiptOffset: -40, requestOffset: -38, resultOffset: -32, expiryOffset: 180, testStatus: '적합' }),
    makeBatch(today, { id: 'batch-010', materialId: 'material-09', lotNumber: 'LOT-I900', testNumber: 'QC-909', receiptOffset: -30, requestOffset: -28, resultOffset: -22, expiryOffset: 210, testStatus: '적합' }),
    makeBatch(today, { id: 'batch-011', materialId: 'material-10', lotNumber: 'LOT-J1000', testNumber: 'QC-1001', receiptOffset: -20, requestOffset: -18, resultOffset: -12, expiryOffset: 240, testStatus: '적합' }),
  ];

  const inboundQuantities = [60, 40, 100, 75, 45, 20, 80, 55, 35, 90, 25];
  const transactions = batches.map((batch, index) => ({
    id: `inbound-${String(index + 1).padStart(3, '0')}`,
    batchId: batch.id,
    type: 'inbound',
    quantity: inboundQuantities[index],
    date: batch.receiptDate,
  }));

  return { materials, batches, transactions };
}

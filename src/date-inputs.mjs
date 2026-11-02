export function getLinkedDateMinimumUpdate(fieldName, value) {
  if (fieldName === 'receiptDate') {
    return { targetName: 'expiryDate', min: String(value ?? '') };
  }
  if (fieldName === 'testRequestDate') {
    return { targetName: 'resultNotifiedDate', min: String(value ?? '') };
  }
  return null;
}

export function buildOutboundChoiceLabel(view) {
  return `${view.material?.name ?? '원료'} · ${view.batch.lotNumber} · ${view.batch.testNumber} · ${view.batch.receiptDate} · 잔여 ${view.balance}개`;
}

export function filterChoiceLabels(labels, query) {
  const normalizedQuery = String(query ?? '').trim().toLocaleLowerCase();
  if (!normalizedQuery) return [...labels];
  return labels.filter((label) => String(label).toLocaleLowerCase().includes(normalizedQuery));
}

export function resolveOutboundChoice(choice, eligibleViews) {
  const matches = eligibleViews.filter((view) => buildOutboundChoiceLabel(view) === choice);
  return matches.length === 1 ? matches[0].batch.id : null;
}

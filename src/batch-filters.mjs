export function filterBatchViews(views, { testStatus = 'all', expiryStatus = 'all' } = {}) {
  return views.filter(({ batch, expiry }) => (testStatus === 'all' || batch.testStatus === testStatus)
    && (expiryStatus === 'all' || expiry.state === expiryStatus));
}

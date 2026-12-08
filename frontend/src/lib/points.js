export const organizationKinds = { cluster: 'Cluster', unit: 'Unit' }
export const competitions = { cluster: 'Clusters', unit: 'Units' }
export const transactionKinds = { award: 'Activity award', add: 'Manual addition', deduct: 'Manual deduction', reversal: 'Reversal' }

export function queryValues(filters) {
  return new URLSearchParams(Object.entries(filters).filter(([, value]) => value != null && value !== ''))
}

export const ledgerRoot = (zone) => zone ? '/points' : '/my-points'
export const transactionLink = (id, zone) => ledgerRoot(zone) + '?transaction=' + id
export const canReverse = (row) => Boolean(row && (row.kind === 'add' || row.kind === 'deduct') && !row.reversed)

const integerFormat = new Intl.NumberFormat('en-IN')
export function pointText(value, explicitSign = false) {
  if (value == null || value === '') return '—'
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/u.exec(String(value))
  if (!match) return String(value)
  const [, negative, whole, fraction = ''] = match
  const sign = /[1-9]/u.test(whole + fraction) ? negative ? '−' : explicitSign ? '+' : '' : ''
  return sign + integerFormat.format(BigInt(whole)) + '.' + fraction.padEnd(2, '0')
}

export function isAdjustmentAmount(value) {
  return /^(?:[0-9]{1,7}(?:\.[0-9]{1,2})?|\.[0-9]{1,2})$/u.test(value) && /[1-9]/u.test(value)
}

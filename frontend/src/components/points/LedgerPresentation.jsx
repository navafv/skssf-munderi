import { Plus, RotateCcw } from 'lucide-react'
import { activityLink } from '../ActivityParts'
import { RowActions } from '../overlays'
import { Badge, Button, Card, SectionHeader, TextLink } from '../ui'
import { formatActivityTime } from '../../lib/branding'
import { canReverse, ledgerRoot, organizationKinds, pointText, queryValues, transactionKinds, transactionLink } from '../../lib/points'

export function PointsAmount({ value, signed = false }) {
  const text = pointText(value, signed)
  const sign = text.startsWith('−') ? 'negative' : text.startsWith('+') ? 'positive' : undefined
  return <span className="points-amount" data-sign={sign}>{text}</span>
}

export function LedgerSummary({ summary }) {
  return <dl className="ledger-summary">
    <div><dt>Net points</dt><dd><PointsAmount value={summary.net} /></dd></div>
    <div><dt>Activity awards</dt><dd><PointsAmount value={summary.awards} signed /></dd>
      {summary.late_deductions != null && /[1-9]/u.test(summary.late_deductions) &&
        <dd className="ledger-summary-detail">After {pointText(summary.late_deductions)} in late deductions</dd>}</div>
    <div><dt>Manual adjustments</dt><dd className="ledger-summary-adjustments">
      <span><small>Added</small><PointsAmount value={summary.additions} signed /></span>
      <span><small>Deducted</small><PointsAmount value={summary.deductions} signed /></span>
    </dd></div>
    <div><dt>Reversals</dt><dd><PointsAmount value={summary.reversals} signed /></dd></div>
  </dl>
}

export function TransactionType({ row }) {
  return <span>{transactionKinds[row.kind] || row.kind_label}{row.reversed && <> · <Badge>Reversed</Badge></>}</span>
}

export function TransactionDate({ value, timezone }) {
  return <time dateTime={value}>{formatActivityTime(value, timezone)}</time>
}

export function TransactionActions({ row, zone }) {
  return <RowActions label="Transaction actions">{(close) => <>
    <TextLink className="menu-item" to={transactionLink(row.id, zone)} onClick={close}>View transaction</TextLink>
    {row.activity && <TextLink className="menu-item" to={activityLink(row.activity, zone)} onClick={close}>View activity</TextLink>}
    {zone && canReverse(row) && <TextLink className="menu-item" to={`/points/${row.id}/reverse`} onClick={close}>Reverse transaction</TextLink>}
  </>}</RowActions>
}

export function TransactionDetails({ row, zone, timezone }) {
  const root = ledgerRoot(zone)
  return <Card className="stack transaction-detail">
    <SectionHeader title="Transaction details" actions={<Button tone="ghost" to={root + '?view=transactions'}>Transaction history</Button>} />
    <div className="transaction-header">
      <div><p>{row.organization_name} · {organizationKinds[row.organization_type]}</p><TransactionType {...{ row }} /></div>
      <strong><PointsAmount value={row.amount} signed /></strong>
    </div>
    <dl className="ledger-facts">
      <div><dt>Posted</dt><dd><TransactionDate value={row.created_at} {...{ timezone }} /></dd></div>
      <div><dt>Reporting year</dt><dd>{row.reporting_year || 'Unassigned'}</dd></div>
      <div><dt>Wing</dt><dd>{row.wing || 'General activity'}</dd></div>
      {row.parent_cluster && <div><dt>Recorded parent Cluster</dt><dd>{row.parent_cluster}</dd></div>}
      {zone && row.actor && <div><dt>Posted by</dt><dd>{row.actor}</dd></div>}
      {row.activity && <div><dt>Activity</dt><dd>
        <TextLink to={activityLink(row.activity, zone)}>{row.event_title || 'View activity'}</TextLink>
        {row.revision != null && <small className="muted">Submitted revision {row.revision}</small>}
      </dd></div>}
      {row.original && <div><dt>Linked transaction</dt><dd>
        <TextLink to={transactionLink(row.original, zone)}>{row.kind === 'reversal' ? 'View original transaction' : 'View related transaction'}</TextLink>
      </dd></div>}
    </dl>
    {row.reason && <section className="stack compact-stack"><SectionHeader title="Reason" as="h3" /><p className="preserve-lines">{row.reason}</p></section>}
    {zone && <div className="actions">
      {canReverse(row) && <Button icon={RotateCcw} to={`/points/${row.id}/reverse`} tone="outline">Reverse transaction</Button>}
      {row.kind === 'award' && row.activity && !row.reversed && <Button to={activityLink(row.activity, true)} tone="outline">Open activity review</Button>}
      {row.kind !== 'reversal' && <Button icon={Plus} to={'/points/adjust?' + queryValues({ original: row.id })} tone="ghost">Post related adjustment</Button>}
    </div>}
  </Card>
}

import { EventError } from '../EventParts'
import { Button, Card, SectionHeader, Skeleton } from '../ui'
import { useData } from '../../lib/useData'

const main = {
  assigned: 'Organizations assigned', eligible: 'Eligible assignments', completed: 'Reports received from eligible organizations',
  outstanding: 'Reports pending', approved: 'Approved', rejected: 'Rejected', completion_rate: 'Completion rate',
}
const detail = {
  live: 'Active assignments', withdrawals: 'Withdrawal records', withdrawn_only: 'Withdrawn organizations',
  reported: 'Reports across all assignments', pending: 'Awaiting review', corrections: 'Corrections requested',
  on_time: 'On time', late: 'Late reports', participation_rate: 'Organization participation', approval_rate: 'Approval rate',
}
const points = { awards: 'Awards', additions: 'Bonuses', deductions: 'Deductions', reversals: 'Reversals', net: 'Net points' }

function Totals({ labels, rows }) {
  return <dl className="event-participation-totals">{Object.entries(labels).map(([key, label]) =>
    <div key={key}><dt>{label}</dt><dd>{rows[key] == null ? '—' : key.endsWith('_rate') ? `${rows[key]}%` : rows[key]}</dd></div>)}</dl>
}

export function EventParticipation({ id, targetType }) {
  const { data, error, reload } = useData(`analytics/summary/?event_scope=${id}`)
  if (error) return <EventError {...{ error }} retry={reload} />
  if (!data) return <Skeleton label="Loading event participation…" />
  return <section className="stack">
    <SectionHeader title="Event participation"
      description="Reports pending and completion rates use eligible assignments. Closed events retain their historical eligibility." />
    <div className="event-record-list">{Object.entries(data).filter(([kind, values]) =>
      targetType === 'both' || targetType === kind || values.assigned > 0).map(([kind, values]) => <Card className="stack" key={kind}>
      <SectionHeader title={kind === 'cluster' ? 'Clusters' : 'Units'} as="h3" />
      <Totals labels={main} rows={values} />
      <details className="event-extra-details">
        <summary>Assignment history and points</summary>
        <Totals labels={detail} rows={values} />
        <Totals labels={points} rows={values.points} />
      </details>
      <Button to={'/activities?' + new URLSearchParams({ event: id, organization_type: kind, status: 'all' })} tone="secondary">
        Review reports
      </Button>
    </Card>)}</div>
  </section>
}

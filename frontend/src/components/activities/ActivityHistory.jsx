import { useState } from 'react'
import { activityPath } from '../ActivityParts'
import { EventError } from '../EventParts'
import { pointText } from '../../lib/points'
import { Button, EmptyState, Pagination, SectionHeader, Skeleton, TextLink } from '../ui'
import { formatActivityTime } from '../../lib/branding'
import { useData } from '../../lib/useData'
import { ActivityContent, RequirementChecks } from './ActivityReport'

export const pointsLink = (id, zone) => `${zone ? '/points' : '/my-points'}?transaction=${id}`

export function PointsBreakdown({ scoring }) {
  if (!scoring) return null
  return <dl className="activity-facts">
    {[['Maximum points', scoring.maximum], ['Base points', scoring.base], ['Configured late deduction', scoring.configured_deduction],
      ['Applied deduction', scoring.deduction], ['Final points', scoring.final]].filter(([, value]) => value != null).map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{pointText(value)}</dd></div>)}
  </dl>
}

export function ReviewHistory({ activity, zone, timezone }) {
  const [page, setPage] = useState(1)
  const { data, error, reload } = useData(activityPath(activity.id, `reviews/?history=1&page=${page}`))
  return <section className="stack compact-stack">
    <SectionHeader title="Review decisions" />
    {error && <EventError {...{ error }} retry={() => page === 1 ? reload() : setPage(1)} />}
    {!data && !error && <Skeleton label="Loading review decisions…" />}
    {data?.count === 0 && <p className="muted">No review decisions yet.</p>}
    {data?.results.length > 0 && <ol className="activity-history-list">{data.results.map((decision) => <li key={decision.id}>
      <strong>{decision.label}</strong>
      <small className="muted">Revision {decision.revision} · <time dateTime={decision.created_at}>{formatActivityTime(decision.created_at, timezone)}</time>
        {decision.actor && ` · ${decision.actor}`}</small>
      {decision.remarks && <p className="preserve-lines">{decision.remarks}</p>}
      {decision.correction_deadline && <p>Correction due {formatActivityTime(decision.correction_deadline, timezone)}</p>}
      {zone && decision.internal_notes && <p className="preserve-lines"><strong>Private Zone notes</strong> {decision.internal_notes}</p>}
      {decision.scoring && <details className="activity-disclosure"><summary>Points calculation</summary><PointsBreakdown scoring={decision.scoring} /></details>}
      {decision.transaction && <TextLink to={pointsLink(decision.transaction, zone)}>View points transaction</TextLink>}
    </li>)}</ol>}
    {data?.count > 0 && <Pagination {...data} {...{ page }} onChange={setPage} />}
  </section>
}

const comparisonFields = {
  title: 'Title', start_date: 'Activity date', end_date: 'End date', report: 'Report text', venue: 'Venue',
  participant_count: 'Participant count', references: 'Reference links',
}

export function RevisionHistory({ activity, zone, timezone }) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const index = useData(activityPath(activity.id, `revisions/?page=${page}`))
  const detail = useData(selected && selected !== activity.revision ? activityPath(activity.id, `revisions/${selected}/`) : null)
  const older = detail.data?.activity
  const differences = older ? Object.entries(comparisonFields).filter(([field]) =>
    JSON.stringify(older[field]) !== JSON.stringify(activity[field])).map(([, label]) => label) : []

  return <section className="stack compact-stack">
    <SectionHeader title="Submitted revisions" />
    {index.error && <EventError error={index.error} retry={() => page === 1 ? index.reload() : setPage(1)} />}
    {!index.data && !index.error && <Skeleton label="Loading submitted versions…" />}
    {index.data?.count === 0 && <EmptyState title="No submitted revisions" />}
    {index.data?.results.length > 0 && <ol className="activity-history-list">{index.data.results.map((row) => <li key={row.id}>
      <div className="activity-revision-row">
        <div><strong>Revision {row.number}{row.number === activity.revision && ' · Current'}</strong>
          <small className="muted">{formatActivityTime(row.submitted_at, timezone)}{row.submitted_by && ` · ${row.submitted_by}`}</small></div>
        <Button tone="outline" aria-expanded={selected === row.number} onClick={() => setSelected(selected === row.number ? null : row.number)}>
          {selected === row.number ? 'Close revision' : 'View revision'}
        </Button>
      </div>
    </li>)}</ol>}
    {index.data?.count > 0 && <Pagination {...index.data} {...{ page }} onChange={(value) => { setSelected(null); setPage(value) }} />}
    {selected === activity.revision && <RequirementChecks checks={activity.checks} title="Current revision requirements" />}
    {selected && selected !== activity.revision && <>
      {detail.error && <EventError error={detail.error} retry={detail.reload} />}
      {!detail.data && !detail.error && <Skeleton label="Loading selected revision…" />}
      {older && <section className="stack">
        <SectionHeader title={`Revision ${selected} · ${older.title || 'Untitled activity'}`} />
        {differences.length > 0 && <p className="muted">Fields that differ from the current revision · {differences.join(', ')}.</p>}
        <ActivityContent activity={older} zone={zone} />
        <RequirementChecks checks={detail.data.checks} title="Requirements for this revision" />
      </section>}
    </>}
  </section>
}

export function ActivityHistory({ activity, zone, timezone }) {
  const [visible, setVisible] = useState(null)
  function toggle(value) { setVisible((current) => current === value ? null : value) }
  return <section className="stack compact-stack">
    <SectionHeader title="Activity history" />
    <div className="actions">
      <Button tone="outline" aria-expanded={visible === 'decisions'} onClick={() => toggle('decisions')}>Decision history</Button>
      <Button tone="outline" aria-expanded={visible === 'revisions'} onClick={() => toggle('revisions')}>Submitted revisions</Button>
    </div>
    {visible === 'decisions' && <ReviewHistory key={activity.version} {...{ activity, zone, timezone }} />}
    {visible === 'revisions' && <RevisionHistory {...{ activity, zone, timezone }} />}
  </section>
}

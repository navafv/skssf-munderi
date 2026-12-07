import { useState } from 'react'
import { Modal } from '../components/overlays'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, FilterBar, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton } from '../components/ui'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'

function EventAuditDetails({ details, timezone }) {
  function display(value) {
    if (value === null || value === '') return '—'
    return typeof value === 'object' ? JSON.stringify(value) : String(value)
  }
  return <>
    {details.from_status && <p>{details.from_status} → {details.to_status}</p>}
    {details.reason && <p>{details.reason}</p>}
    {details.recipients && <p>{details.recipients.cluster} Clusters · {details.recipients.unit} Units</p>}
    {details.previous_deadline && <p>{formatActivityTime(details.previous_deadline, timezone)} → {formatActivityTime(details.deadline, timezone)}</p>}
    {details.organization && <p>{details.organization} ({details.code})</p>}
    {details.visible_at && <p>Visible from {formatActivityTime(details.visible_at, timezone)}</p>}
    {details.reference_code && <p>Reference {details.reference_code}</p>}
    {details.source_code && <p>Copied from {details.source_code}</p>}
    {details.asset_id && <p>{details.title || details.kind} · File #{details.asset_id}{details.replaced_id ? ` replaces #${details.replaced_id}` : ''}</p>}
    {details.changes && <details className="event-audit"><summary>Review {Object.keys(details.changes).length} changed fields</summary>
      <dl>{Object.entries(details.changes).map(([field, change]) => <div key={field}>
        <dt>{field.replaceAll('_', ' ')}</dt>{change.redacted ? <dd>Changed</dd> : <>
          <dd>Previous: {display(change.from)}</dd><dd>Updated: {display(change.to)}</dd></>}
      </div>)}</dl>
    </details>}
  </>
}

export function ActivityTable({ rows, onDetail }) {
  const { timezone } = useBranding()
  const columns = [
    { key: 'event', label: 'Event', rowHeader: true, render: (item) => <Badge>{item.event.replace(/[._]/g, ' ')}</Badge> },
    { key: 'subject', label: 'Record', render: (item) => <>{item.subject || '—'}{item.account && item.account !== item.subject && <small>{item.account}</small>}</> },
    { key: 'actor', label: 'By', render: (item) => item.actor || 'System' },
    { key: 'details', label: 'Details', render: ({ details, event }) => {
      if (event.startsWith('review.')) return <>Revision {details.revision}
        {details.remarks && <small className="preserve-lines">{details.remarks}</small>}</>
      if (event.startsWith('points.')) return <>{details.organization} · {details.amount} points
        <small className="preserve-lines">{details.reason}</small></>
      if (event.startsWith('event.')) return <EventAuditDetails {...{ details, timezone }} />
      if (event === 'activity.submitted') return <>{details.organization}
        <small>{details.activity_type === 'assigned' ? 'Assigned event report' : 'Independent activity'}{details.is_late ? ' · Late' : ''}</small>
      </>
      if (details.member_name) return [details.member_name, details.designation, details.term, details.source_term ? "Copied from " + details.source_term : ""].filter(Boolean).join(" · ")
      if (details.from_term) return `${details.from_term} → ${details.to_term} · ${details.member_count} members`
      if (details.version) return `Revision ${details.version}${details.to_status ? " · " + details.to_status : ""}`
      if (details.from_cluster || details.to_cluster) {
        return `${details.from_cluster?.name || 'Unknown Cluster'} → ${details.to_cluster?.name || 'Unknown Cluster'}`
      }
      if (details.from_status) return <>{details.from_status} → {details.to_status}{details.affected_unit_ids?.length > 0 && <small>{details.affected_unit_ids.length} affected Units</small>}{details.reason && <small>{details.reason}</small>}</>
      if (details.to_organization) return details.to_organization
      return details.fields?.length ? details.fields.map((name) => name.replaceAll('_', ' ')).join(', ') : '—'
    } },
    ...(onDetail ? [{ key: 'open', label: 'Record details', render: (item) =>
      <Button tone="quiet" onClick={() => onDetail(item.id)}>Open details</Button> }] : []),
    { key: 'created_at', label: 'Date and time', render: (item) => <time dateTime={item.created_at}>{formatActivityTime(item.created_at, timezone)}</time> },
  ]
  return <DataTable columns={columns} rows={rows} label="Administrative activity" />
}

export function ActivityPage({ scope }) {
  const [selected, setSelected] = useState(null)
  const [filters, setFilters] = useState({ search: '', category: '', page: 1 })
  const path = scope ? `organizations/${scope.kind}s/${scope.id}/activity/` : 'zone/activity/'
  const { data, error, reload } = useData(`${path}?${new URLSearchParams(filters)}`)
  return <section className="stack">
    {scope ? <SectionHeader title="Administrative history" /> : <PageHeader title="Activity log" description="Review organization and account administration." />}
    {selected && <AuditDetail id={selected} onClose={() => setSelected(null)} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" placeholder="Event, organization or account" maxLength={150} />
      <Select label="Category" name="category"><option value="">All events</option><option value="organization">Organization</option><option value="account">Account</option><option value="committee">Committee</option>{!scope && <><option value="activity_config">Activity configuration</option><option value="event">Events</option><option value="submission">Activity submissions</option><option value="review">Activity reviews</option><option value="points">Points ledger</option><option value="announcement">Announcements</option><option value="report">Report exports</option><option value="security">Sign-in and password security</option></>}{!scope && <option value="zone">Zone settings</option>}</Select>
      <Button tone="secondary" type="submit">Apply filters</Button>
    </FilterBar>
    {error && <ErrorState description={error.message} action={<Button onClick={() => filters.page === 1 ? reload() : setFilters((previous) => ({ ...previous, page: 1 }))}>Reload activity</Button>} />}
    {!data && !error && <Skeleton label="Loading administrative activity…" />}
    {data?.results.length === 0 && <EmptyState title="No activity found" />}
    {data?.results.length > 0 && <Card className="directory">
      <ActivityTable rows={data.results} onDetail={setSelected} />
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    </Card>}
  </section>
}

function AuditDetail({ id, onClose }) {
  const { timezone } = useBranding()
  const result = useData(`zone/activity/${id}/`)
  return <Modal title="Audit record" onClose={onClose}>
    {result.error && <ErrorState description={result.error.message} action={<Button onClick={result.reload}>Retry</Button>} />}
    {!result.error && !result.data && <Skeleton label="Loading audit record…" />}
    {result.data && <div className="stack">
      <p>{result.data.event.replace(/[._]/g, ' ')} · {formatActivityTime(result.data.created_at, timezone)}</p>
      <p>{[result.data.actor || 'System', result.data.subject, result.data.account].filter(Boolean).join(' · ')}</p>
      {Object.entries(result.data.details).length > 0 && <dl className="detail-grid">
        {Object.entries(result.data.details).map(([key, value]) => <div key={key}>
          <dt>{key.replaceAll('_', ' ')}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd>
        </div>)}
      </dl>}
    </div>}
  </Modal>
}

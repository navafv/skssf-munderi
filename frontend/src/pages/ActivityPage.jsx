import { useState } from 'react'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { Modal } from '../components/overlays'
import { BackLink, Button, Card, DataTable, EmptyState, ErrorState, FilterBar, OptionList, PageHeader, Pagination, SectionHeader, Select, Skeleton } from '../components/ui'
import { formatActivityTime, useBranding } from '../lib/branding'
import { pointText } from '../lib/points'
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

const auditGroups = {
  organization: 'Organizations', account: 'Accounts', committee: 'Historical committee records',
  activity_config: 'Wings and reporting years', event: 'Events', submission: 'Activity submissions',
  review: 'Activity reviews', points: 'Points ledger', announcement: 'Announcements',
  report: 'Report exports', security: 'Account security', zone: 'Portal profile',
}

function actionLabel(event) { return event.replace(/[._]/gu, ' ').replace(/^./u, (letter) => letter.toUpperCase()) }

function activityReason(item) {
  const { reason, remarks, from_status: from, to_status: to, from_cluster: fromCluster, to_cluster: toCluster } = item.details
  if (reason || remarks) return reason || remarks
  if (fromCluster || toCluster) return `${fromCluster?.name || '—'} → ${toCluster?.name || '—'}`
  return from && to ? `${from} → ${to}` : '—'
}

export function ActivityTable({ rows, loading = false }) {
  const [selected, setSelected] = useState(null)
  const { timezone } = useBranding()
  const columns = [
    { key: 'event', label: 'Action', rowHeader: true, render: (item) => actionLabel(item.event) },
    { key: 'subject', label: 'Record', render: (item) => item.subject || item.account || '—' },
    { key: 'actor', label: 'Actor', render: (item) => item.actor || 'System' },
    { key: 'created_at', label: 'Date and time', render: (item) => <time dateTime={item.created_at}>{formatActivityTime(item.created_at, timezone)}</time> },
    { key: 'reason', label: 'Reason', render: (item) => <p className="office-audit-reason">{activityReason(item)}</p> },
    { key: 'open', label: 'Details', render: (item) => <Button tone="quiet" onClick={() => setSelected(item.id)}
      aria-label={`View audit details for ${actionLabel(item.event)}`}>View details</Button> },
  ]
  return <>
    <DataTable {...{ columns, rows, loading }} label="Administrative audit history" />
    {selected && <AuditDetail id={selected} onClose={() => setSelected(null)} />}
  </>
}

export function ActivityPage({ scope }) {
  const { values, update, clear } = useDirectoryQuery({ search: '', category: '', page: 1 })
  const query = new URLSearchParams({ ...values, ...(scope ? { subject_type: scope.kind, subject: scope.id } : {}) })
  const { data, error, reload, refreshing } = useData('audit/?' + query, { delay: values.search ? 300 : 0, keepOnReload: true })
  const filtered = Boolean(values.search || values.category)
  const groups = scope ? { organization: auditGroups.organization, account: auditGroups.account } : auditGroups
  return <section className="stack office-workspace">
    {scope ? <SectionHeader title="Administrative history" /> : <PageHeader title="Audit history" actions={<BackLink to="/settings" className="desktop-back-action">Settings</BackLink>} />}
    <DirectorySearch label="Search audit history" placeholder="Action, record or account" value={values.search}
      onSearch={(search) => update({ search, page: 1 })} />
    <FilterBar label="Audit filters" mobileSheet collapsible
      activeFilters={values.category ? [{ key: 'category', label: 'Category', value: groups[values.category] || values.category }] : []}
      onClear={() => update({ category: '', page: 1 })} onSubmit={(event) => {
        event.preventDefault()
        update({ category: new FormData(event.currentTarget).get('category'), page: 1 })
      }}>
      <Select label="Category" name="category" defaultValue={values.category}><option value="">All categories</option><OptionList entries={groups} /></Select>
      <Button type="submit">Apply filter</Button>
    </FilterBar>
    {error && <ErrorState description={error.message} action={<Button onClick={() => values.page === 1 ? reload() : update({ page: 1 })}>Retry</Button>} />}
    {!data && !error && <Skeleton label="Loading audit history…" />}
    {data?.results.length === 0 && <EmptyState title={filtered ? 'No matching audit records' : 'No audit records'}
      action={filtered && <Button tone="outline" onClick={clear}>Clear filters</Button>} />}
    {data?.results.length > 0 && <Card className="directory">
      <ActivityTable rows={data.results} loading={refreshing} />
      <Pagination {...data} page={values.page} onChange={(page) => update({ page })} />
    </Card>}
  </section>
}

function AuditDetail({ id, onClose }) {
  const { timezone } = useBranding()
  const result = useData(`audit/${id}/`)
  const row = result.data
  const details = row?.details
  const event = row?.event.startsWith('event.')
  return <Modal title="Audit record" onClose={onClose}>
    {result.error && <ErrorState description={result.error.message} action={<Button onClick={result.reload}>Retry</Button>} />}
    {!result.error && !row && <Skeleton label="Loading audit record…" />}
    {row && <div className="stack">
      <SectionHeader title={actionLabel(row.event)} />
      <dl className="detail-grid">
        <div><dt>Record</dt><dd>{row.subject || '—'}</dd></div>
        <div><dt>Actor</dt><dd>{row.actor || 'System'}</dd></div>
        {row.account && row.account !== row.subject && <div><dt>Account</dt><dd>{row.account}</dd></div>}
        <div><dt>Date and time</dt><dd><time dateTime={row.created_at}>{formatActivityTime(row.created_at, timezone)}</time></dd></div>
      </dl>
      {event ? <EventAuditDetails {...{ details, timezone }} /> : <>
        {activityReason(row) !== '—' && <p className="preserve-lines">{activityReason(row)}</p>}
        {details.amount != null && <p>{pointText(details.amount, true)} points</p>}
        {Object.keys(details).length > 0 && <details className="advanced-filters">
          <summary>Additional record details</summary>
          <dl className="detail-grid">{Object.entries(details).map(([key, value]) => <div key={key}>
            <dt>{key.replaceAll('_', ' ')}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd>
          </div>)}</dl>
        </details>}
      </>}
    </div>}
  </Modal>
}

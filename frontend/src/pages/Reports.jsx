import { useState } from 'react'
import { ActivityChoice } from '../components/ActivityChoice'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { activityStates, activityTypes } from '../components/ActivityParts'
import { Alert, Button, Card, DataTable, DateInput, EmptyState, FilterBar, Input, PageHeader, Pagination, SearchField, Select, Skeleton, StatCard } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'

const endpoint = 'office/reports/'
const orgs = ['clusters', 'units', 'org_status', 'unit_distribution', 'profile']
const committees = ['committee', 'committee_current', 'designation']
const events = ['events', 'recipients', 'outstanding', 'completion']
const ledger = ['points', 'points_groups', 'awards', 'adjustments', 'reversals', 'event_points']
const types = { award: 'Approval award', add: 'Manual addition', deduct: 'Manual deduction', reversal: 'Reversal' }
const filters = [['term', 'Committee term'], ['reporting_period', 'Reporting period'], ['wing', 'Wing'], ['category', 'Category'], ['event', 'Assigned event']]
const title = (key) => key.replaceAll('_', ' ').replace(/^./u, (text) => text.toUpperCase())

export function ReportsPage() {
  const zone = useAuth().user.role === 'zone'
  const catalog = useData(endpoint)
  if (catalog.error) return <EventError error={catalog.error} retry={catalog.reload} />
  if (!catalog.data) return <Skeleton label="Loading report catalog…" />
  return <Workspace {...{ zone }} catalog={catalog.data} />
}

function Workspace({ zone, catalog }) {
  const [report, setReport] = useState(zone ? 'clusters' : 'profile')
  return <section className="stack">
    <PageHeader title={zone ? 'Reports' : 'My Reports'} description="Preview database-backed records before exporting PDF or Excel." />
    <Select label="Report" value={report} onChange={(event) => setReport(event.target.value)}>
      {Object.entries(catalog).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </Select>
    <Report key={report} {...{ report, zone }} />
  </section>
}

function Report({ report, zone }) {
  const [query, setQuery] = useState({})
  const [page, setPage] = useState(1)
  const [error, setError] = useState(null)
  const { submit, busy } = useSubmission()
  const opts = useData('analytics/options/')
  const ranking = report === 'rankings'
  const organization = orgs.includes(report)
  const committee = committees.includes(report)
  const ledgerReport = ledger.includes(report)
  const activity = !organization && !committee && !ranking && !ledgerReport && !events.includes(report) && report !== 'wing_performance'
  const applied = new URLSearchParams(query)
  const result = useData(endpoint + report + '/?' + new URLSearchParams({ ...query, page }))
  const data = result.data
  function download(format) {
    submit(async () => {
      setError(null)
      try {
        const response = await fetch(`/api/${endpoint}${report}/${format}/?${applied}`, { credentials: 'same-origin', cache: 'no-store' })
        if (!response.ok) {
          const details = await response.json().catch(() => ({}))
          throw Object.assign(new Error(details.detail || `Export failed (${response.status}).`), { details })
        }
        const url = URL.createObjectURL(await response.blob())
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `skssf-${report.replaceAll('_', '-')}.${format}`
        document.body.append(anchor); anchor.click(); anchor.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } catch (failure) { setError(failure) }
    })
  }
  const dimensions = organization ? [] : committee ? filters.filter(([key]) => ['term', 'wing'].includes(key)) : filters
  return <section className="stack">
    {opts.error && <EventError error={opts.error} retry={opts.reload} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setQuery(Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => value)))
      setPage(1); setError(null)
    }}>
      {zone && (ranking || !organization || report === 'org_status') && <Select label="Organization type" name="kind">
        {!ranking && report !== 'org_status' && <option value="">All types</option>}
        <option value="cluster">Cluster</option><option value="unit">Unit</option>
      </Select>}
      {zone && !ranking && report !== 'profile' && (report === 'clusters' || report === 'unit_distribution' ? ['cluster'] : ['cluster', 'unit'])
        .map((kind) => <ActivityChoice key={kind} endpoint="analytics/options/" lookup={kind} name={kind} label={title(kind)} options={opts.data} />)}
      {dimensions.map(([key, label]) => <ActivityChoice key={key} endpoint="analytics/options/" lookup={key} name={key} {...{ label }}
        options={opts.data} extra={key === 'wing' ? <option value="general">General</option> : null} />)}
      {!organization && !ranking && <><DateInput label="From" name="from" /><DateInput label="Through" name="through" /></>}
      {activity && <>
        <Select label="Activity type" name="activity_type"><option value="">All types</option>
          {Object.entries(activityTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select>
        <Select label="Review status" name="status"><option value="">All statuses</option>
          {Object.entries(activityStates).filter(([key]) => key !== 'draft').map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select>
      </>}
      {ledgerReport && <Select label="Transaction type" name="transaction_type"><option value="">All types</option>
        {Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select>}
      {ranking && <>
        <SearchField label="Organization name or code" name="search" maxLength={150} />
        <Select label="Ranking population" name="population"><option value="current">Currently eligible</option><option value="historical">Historical eligibility</option></Select>
        <Input name="year" label="Calendar year" type="number" min="1900" max="9998" />
        <Input name="month" label="Month number" type="number" min="1" max="12" />
      </>}
      <Button type="submit">Apply report filters</Button>
    </FilterBar>
    <FormError {...{ error }} />
    {result.error && <EventError error={result.error} retry={result.reload} />}
    {!data && !result.error && <Skeleton label="Preparing report preview…" />}
    {data && <>
      <Card className="stack">
        <h2>{data.title}</h2>
        <p>{data.count} records · {new Date(data.generated).toLocaleString('en-IN', { timeZone: data.timezone })} · {data.timezone}</p>
        {Object.keys(data.filters).length > 0 && <dl className="detail-grid">{Object.entries(data.filters).map(([key, value]) =>
          <div key={key}><dt>{title(key)}</dt><dd>{value}</dd></div>)}</dl>}
        <details><summary>Metric definitions</summary><ul>{data.definitions.map((item) => <li key={item}>{item}</li>)}</ul></details>
        <div className="event-metrics">{Object.entries(data.summary).map(([key, value]) =>
          <StatCard key={key} title={title(key)} value={value ?? '—'} />)}</div>
        {data.count > data.limit && <Alert tone="warning">Narrow the filters to {data.limit} records or fewer to export.</Alert>}
        <div className="actions">
          <Button tone="secondary" busy={busy} disabled={data.count > data.limit} onClick={() => download('pdf')}>Download PDF</Button>
          <Button tone="secondary" busy={busy} disabled={data.count > data.limit} onClick={() => download('xlsx')}>Download Excel</Button>
        </div>
      </Card>
      {data.count === 0 ? <EmptyState title="No matching report records" /> : <Card className="directory">
        <DataTable label={data.title} rows={data.results.map((cells, id) => ({ id, cells }))}
          columns={data.columns.map((label, index) => ({ key: String(index), label, render: (row) => row.cells[index] ?? '—' }))} />
        <Pagination {...data} {...{ page }} onChange={setPage} />
      </Card>}
    </>}
  </section>
}

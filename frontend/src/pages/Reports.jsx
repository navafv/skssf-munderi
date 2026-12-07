import { Download, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { ActivityChoice } from '../components/ActivityChoice'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { activityStates, activityTypes } from '../components/ActivityParts'
import { Alert, Button, Card, DataTable, DateInput, EmptyState, FilterBar, Input, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton, StatCard } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatActivityTime } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'

const endpoint = 'office/reports/'
const orgs = ['clusters', 'units', 'org_status', 'unit_distribution', 'profile']
const committees = ['committee', 'committee_current', 'designation']
const events = ['events', 'recipients', 'outstanding', 'completion']
const ledger = ['points', 'points_groups', 'awards', 'adjustments', 'reversals', 'event_points']
const catalogGroups = [
  ['Organizations', orgs], ['Committees', committees], ['Events', [...events, 'timeliness']],
  ['Activities', ['activities', 'assigned', 'independent', 'activity_groups', 'statuses', 'approved', 'rejected']],
  ['Points', ledger], ['Performance', ['wing_performance', 'rankings']],
]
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
  const [search, setSearch] = useState('')
  const [report, setReport] = useState(zone ? 'clusters' : 'profile')
  const known = new Set(catalogGroups.flatMap(([, keys]) => keys))
  const groups = [...catalogGroups, ['More reports', Object.keys(catalog).filter((key) => !known.has(key))]]
  const matches = (key) => catalog[key]?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  return <section className="stack">
    <PageHeader title={zone ? 'Reports' : 'My Reports'} description="Preview records and export the filtered results." />
    <Card className="stack">
      <SectionHeader title="Report catalog" />
      <div className="pick-report">
        <SearchField label="Find a report" placeholder="Search by report name" value={search}
          onChange={(event) => setSearch(event.target.value)} />
        <Select label="Report" value={report} onChange={(event) => setReport(event.target.value)}>
          {groups.map(([label, keys]) => {
            const visible = keys.filter((key) => catalog[key] && (key === report || matches(key)))
            return visible.length > 0 && <optgroup key={label} label={label}>
              {visible.map((key) => <option value={key} key={key}>{catalog[key]}</option>)}
            </optgroup>
          })}
        </Select>
      </div>
      {!Object.keys(catalog).some(matches) && <p className="muted" role="status">No reports match your search.</p>}
    </Card>
    <Report key={report} {...{ report, zone }} />
  </section>
}

function Report({ report, zone }) {
  const [query, setQuery] = useState({})
  const [page, setPage] = useState(1)
  const [error, setError] = useState(null)
  const [formatInProgress, setFormatInProgress] = useState(null)
  const [kind, setKind] = useState(report === 'rankings' || report === 'org_status' ? 'cluster' : '')
  const { submit, busy } = useSubmission()
  const opts = useData('analytics/options/')
  const ranking = report === 'rankings'
  const organization = orgs.includes(report)
  const committee = committees.includes(report)
  const ledgerReport = ledger.includes(report)
  const dateBasis = events.includes(report) ? 'Event start'
    : ranking || ledgerReport ? 'Transaction date'
      : committee ? 'Appointment recorded'
        : report === 'wing_performance' ? 'First submission and transaction dates' : 'First submission'
  const activity = !organization && !committee && !ranking && !ledgerReport && !events.includes(report) && report !== 'wing_performance'
  const reportOrgChoices = report === 'clusters' || report === 'unit_distribution' || kind === 'cluster' ? ['cluster']
    : committee && kind === 'unit' ? ['unit'] : committee ? [] : ['cluster', 'unit']
  const applied = new URLSearchParams(query)
  const result = useData(endpoint + report + '/?' + new URLSearchParams({ ...query, page }))
  const data = result.data
  function download(format) {
    submit(async () => {
      setError(null)
      setFormatInProgress(format)
      try {
        const blob = await apiRequest(`${endpoint}${report}/${format}/?${applied}`, { responseType: 'blob' })
        const contentType = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        if (blob.type !== contentType || !blob.size) throw new Error('The server did not return the requested report file.')
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `skssf-${report.replaceAll('_', '-')}.${format}`
        document.body.append(anchor); anchor.click(); anchor.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } catch (failure) { if (failure.name !== 'AbortError') setError(failure) }
      finally { setFormatInProgress(null) }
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
      {zone && (ranking || !organization || report === 'org_status') && <Select label="Organization type" name="kind" value={kind}
        onChange={(event) => setKind(event.target.value)}>
        {!ranking && report !== 'org_status' && <option value="">All types</option>}
        <option value="cluster">Cluster</option><option value="unit">Unit</option>
      </Select>}
      {zone && !ranking && report !== 'profile' && reportOrgChoices.map((type) =>
        <ActivityChoice key={type} endpoint="analytics/options/" lookup={type} name={type} label={title(type)} options={opts.data} />)}
      {dimensions.map(([key, label]) => <ActivityChoice key={key} endpoint="analytics/options/" lookup={key} name={key} {...{ label }}
        options={opts.data} extra={key === 'wing' ? <option value="general">General</option> : null} />)}
      {!organization && <><DateInput label={`${dateBasis} from`} name="from" /><DateInput label={`${dateBasis} through`} name="through" /></>}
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
        <Select label="Ranking population" name="population"><option value="current">Currently eligible</option><option value="historical">Historical creation cohort</option></Select>
        <Input name="year" label="Calendar year" type="number" min="1900" max="9998" />
        <Input name="month" label="Month number" type="number" min="1" max="12" />
      </>}
      <Button type="submit" disabled={busy}>Apply report filters</Button>
    </FilterBar>
    {ranking && <p className="muted">Use either a transaction date range or a calendar year and optional month.</p>}
    <FormError {...{ error }} />
    {result.error && (result.error.status === 400 ? <FormError error={result.error} />
      : <EventError error={result.error} retry={result.reload} />)}
    {!data && !result.error && <Skeleton label="Preparing report preview…" />}
    {data && <>
      <Card className="stack">
        <SectionHeader title={data.title} description={`${data.count} records · ${formatActivityTime(data.generated, data.timezone)} · ${data.timezone}`} />
        {Object.keys(data.filters).length > 0 && <dl className="detail-grid">{Object.entries(data.filters).map(([key, value]) =>
          <div key={key}><dt>{title(key)}</dt><dd>{value}</dd></div>)}</dl>}
        <details><summary>Metric definitions</summary><ul>{data.definitions.map((item) => <li key={item}>{item}</li>)}</ul></details>
        <div className="event-metrics">{Object.entries(data.summary).map(([key, value]) =>
          <StatCard key={key} title={title(key)} value={value ?? '—'} />)}</div>
        {data.count > data.limit && <Alert tone="warning">Narrow the filters to {data.limit} records or fewer to export.</Alert>}
        <div className="report-actions">
          <Button tone="secondary" icon={Download} busy={formatInProgress === 'pdf'} disabled={busy || data.count > data.limit}
            onClick={() => download('pdf')}>{formatInProgress === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}</Button>
          <Button tone="secondary" icon={FileSpreadsheet} busy={formatInProgress === 'xlsx'} disabled={busy || data.count > data.limit}
            onClick={() => download('xlsx')}>{formatInProgress === 'xlsx' ? 'Preparing Excel…' : 'Download Excel'}</Button>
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

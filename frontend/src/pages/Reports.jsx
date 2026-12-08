import { ArrowRight, Download, FileSpreadsheet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { activityStates, activityTypes } from '../components/ActivityParts'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { useToast } from '../components/Toast'
import { LeaderboardScope } from '../components/points/Leaderboard'
import { PointsAmount } from '../components/points/LedgerPresentation'
import { PointsChoice } from '../components/points/PointsChoices'
import { AdvancedFilters, Alert, BackLink, Button, Card, DataTable, DateRange, EmptyState, FormActions, Input, OptionList,
  PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton, TextLink } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatActivityTime, formatPortalDate } from '../lib/branding'
import { transactionKinds } from '../lib/points'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'

const endpoint = 'reports/'
const choices = 'analytics/options/'
const organizationReports = ['clusters', 'units', 'org_status', 'unit_distribution', 'profile']
const eventReports = ['events', 'recipients', 'outstanding', 'completion']
const activityReports = ['activities', 'activity_groups', 'statuses']
const ledgerReports = ['points', 'points_groups', 'event_points']
const descriptions = {
  Organizations: 'Directories, profiles and status',
  'Events and participation': 'Assignments, missing submissions and completion',
  Activities: 'Submitted reports, Wings and outcomes',
  Points: 'Awards, adjustments, reversals and net points',
  Rankings: 'Separate Cluster and Unit standings',
  'Annual summary': 'Reporting-year rollups and Wing performance',
}
const familyPath = (family) => '/reports?' + new URLSearchParams({ family: family.name })
const reportPath = (family, report) => '/reports?' + new URLSearchParams({ family: family.name, report: report.key })
const title = (key) => key.replaceAll('_', ' ').replace(/^./u, (text) => text.toUpperCase())
const pointFields = /^(?:points|net points|general net points|awards|additions|deductions|reversals|net|late deductions)$/iu
const dateFields = /^(?:start|end|posted|first submitted|assigned|withdrawn|submission deadline|deadline|published)$/iu
const kinds = { cluster: 'Clusters', unit: 'Units' }
const displayNames = { recipients: 'Event recipients and submissions', completion: 'Event completion and review outcomes',
  activity_groups: 'Activities by Wing', points_groups: 'Points by Wing', rankings: 'Organization rankings', wing_performance: 'Performance by Wing' }
const reportLabel = (report) => displayNames[report.key] || report.name

export function ReportsPage() {
  const zone = useAuth().user.role === 'zone'
  const catalog = useData(endpoint)
  const [params] = useSearchParams()
  const families = catalog.data?.families || []
  const requested = params.get('report')
  const family = families.find(({ reports }) => reports.some(({ key }) => key === requested)) ||
    families.find(({ name }) => name === params.get('family'))
  const report = family?.reports.find(({ key }) => key === requested)
  const needsOptions = Boolean(report && report.key !== 'profile')
  const [optionsOpened, setOptionsOpened] = useState(false)
  const options = useData(needsOptions || optionsOpened ? choices : null)
  useEffect(() => { if (needsOptions) setOptionsOpened(true) }, [needsOptions])
  if (catalog.error) return <EventError error={catalog.error} retry={catalog.reload} />
  if (!catalog.data) return <Skeleton label="Loading report catalog…" />
  return <section className="stack office-workspace">
    <PageHeader title={zone ? 'Reports' : 'My reports'} actions={family && <BackLink to={report ? familyPath(family) : '/reports'} className={params.has('family') ? 'desktop-back-action' : undefined}>
      {report ? family.name : 'Report families'}
    </BackLink>} />
    {requested && !report && <Alert tone="warning">This report is unavailable for your account.</Alert>}
    {!family ? <ul className="office-family-grid">{families.map((item) => <li key={item.name}>
      <TextLink className="office-directory-link" to={familyPath(item)}>
        <span><strong>{item.name}</strong><small>{descriptions[item.name]}</small></span><ArrowRight aria-hidden="true" />
      </TextLink>
    </li>)}</ul> : !report ? <section className="stack compact-stack">
      <SectionHeader title={family.name} />
      <ul className="office-family-grid">{family.reports.map((item) => <li key={item.key}>
        <TextLink className="office-directory-link" to={reportPath(family, item)}><strong>{reportLabel(item)}</strong><ArrowRight aria-hidden="true" /></TextLink>
      </li>)}</ul>
    </section> : <Report key={report.key} {...{ report, zone, options }} />}
  </section>
}

function ReportFilters({ report, zone, options, applied, busy, onApply, onReset, onEdit }) {
  const key = report.key
  const ranking = key === 'rankings'
  const organization = organizationReports.includes(key)
  const [kind, setKind] = useState(applied?.kind || (ranking || key === 'org_status' ? 'cluster' : ''))
  const [calendar, setCalendar] = useState(Boolean(applied?.year))
  if (key === 'profile') return <Button onClick={() => onApply({})} disabled={busy}>Generate preview</Button>
  const applicableOrganizations = key === 'clusters' || key === 'unit_distribution' || kind === 'cluster' ? ['cluster'] : ['cluster', 'unit']
  const dateBasis = eventReports.includes(key) ? 'Event start dates'
    : ranking || ledgerReports.includes(key) ? 'Posting dates'
      : key === 'annual_summary' ? 'Event, submission and posting dates'
        : key === 'wing_performance' ? 'Submission and posting dates' : 'First submission dates'
  const dimension = (name, label) => <PointsChoice endpoint={choices} lookup={name} {...{ name, label }}
    options={options.data} initial={applied?.[name]} />
  return <Card as="form" className="stack" onChange={(event) => {
    if (event.target.name || event.target.dataset.reportDateMode) onEdit()
  }} onSubmit={(event) => {
    event.preventDefault()
    onApply(Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => value)))
  }}>
    <SectionHeader title="Report filters" />
    {options.error && <EventError error={options.error} retry={options.reload} />}
    <fieldset className="form-grid" disabled={busy}>
      {!organization && dimension('reporting_year', 'Reporting year')}
      {zone && (ranking || !organization || key === 'org_status') && <Select name="kind" label="Organization type" value={kind}
        onChange={(event) => setKind(event.target.value)}>
        {!ranking && key !== 'org_status' && <option value="">All types</option>}<OptionList entries={kinds} />
      </Select>}
      {zone && organization && applicableOrganizations.map((type) =>
        <ActivityChoice key={type} name={type} lookup={type} endpoint={choices} label={type === 'unit' ? 'Unit' : key === 'units' || kind === 'unit' ? 'Parent Cluster' : 'Cluster'}
          options={options.data} defaultValue={applied?.[type]} />)}
    </fieldset>
    {!organization && <AdvancedFilters label="More filters">
      <fieldset className="office-filter-grid" disabled={busy}>
        {dimension('wing', 'Wing')}
        {dimension('event', 'Assigned event')}
        {zone && !ranking && applicableOrganizations.map((type) =>
          <ActivityChoice key={type} name={type} lookup={type} endpoint={choices} label={type === 'cluster' ? 'Cluster or historical parent' : 'Unit'}
            options={options.data} defaultValue={applied?.[type]} />)}
        {activityReports.includes(key) && <>
          <Select label="Activity type" name="activity_type" defaultValue={applied?.activity_type || ''}>
            <option value="">All types</option><OptionList entries={activityTypes} /></Select>
          <Select label="Review status" name="status" defaultValue={applied?.status || ''}>
            <option value="">All statuses</option><OptionList entries={Object.fromEntries(Object.entries(activityStates).filter(([status]) => status !== 'draft'))} />
          </Select>
          <Select label="Submission timing" name="timing" defaultValue={applied?.timing || ''}>
            <option value="">Any timing</option><option value="on_time">On time</option><option value="late">Late</option>
          </Select>
        </>}
        {ledgerReports.includes(key) && <Select name="transaction_type" label="Transaction type" defaultValue={applied?.transaction_type || ''}>
          <option value="">All types</option><OptionList entries={{ ...transactionKinds, manual: 'All manual adjustments' }} />
        </Select>}
        {ranking && <>
          <SearchField label="Organization name or code" name="search" maxLength={150} defaultValue={applied?.search} />
          <Select name="population" label="Ranking population" defaultValue={applied?.population || 'current'}>
            <option value="current">Currently eligible</option><option value="historical">Historical creation cohort</option>
          </Select>
          <Select label="Date filter mode" data-report-date-mode="true" value={calendar ? 'calendar' : 'range'} onChange={(event) => setCalendar(event.target.value === 'calendar')}>
            <option value="range">Date range</option><option value="calendar">Calendar year and month</option>
          </Select>
        </>}
        {calendar ? <>
          <Input name="year" label="Calendar year" type="number" min="1900" max="9998" defaultValue={applied?.year} />
          <Input name="month" label="Month (optional)" type="number" min="1" max="12" defaultValue={applied?.month} />
        </> : <DateRange label={dateBasis} from={{ name: 'from', defaultValue: applied?.from }}
          through={{ name: 'through', defaultValue: applied?.through }} />}
      </fieldset>
    </AdvancedFilters>}
    <FormActions><Button type="submit" disabled={busy}>Generate preview</Button>
      <Button tone="outline" disabled={busy} onClick={onReset}>Reset filters</Button>
    </FormActions>
  </Card>
}

function Report({ report, zone, options }) {
  const [query, setQuery] = useState(null)
  const [page, setPage] = useState(1)
  const [reset, setReset] = useState(0)
  const [error, setError] = useState(null)
  const [formatInProgress, setFormat] = useState(null)
  const [unapplied, setUnapplied] = useState(false)
  const { submit, busy } = useSubmission()
  const toast = useToast()
  const path = endpoint + report.key + '/?'
  const result = useData(query ? path + new URLSearchParams({ ...query, page }) : null)
  const data = result.data
  function apply(values) { setQuery(values); setPage(1); setError(null); setUnapplied(false) }
  function download(format) {
    if (!data || data.count > data.limit) return
    submit(async () => {
      setError(null); setFormat(format)
      try {
        const blob = await apiRequest(path + new URLSearchParams({ ...query, export: format }), { responseType: 'blob' })
        const type = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        if (blob.type !== type || !blob.size) throw new Error('The server did not return the requested report file.')
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `skssf-${report.key.replaceAll('_', '-')}.${format}`
        document.body.append(anchor)
        anchor.click()
        anchor.remove()
        toast({ message: format === 'pdf' ? 'PDF report ready.' : 'Excel report ready.' })
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      } catch (failure) { if (failure.name !== 'AbortError') setError(failure) }
      finally { setFormat(null) }
    })
  }
  return <section className="stack">
    <SectionHeader title={reportLabel(report)} />
    <ReportFilters key={reset} {...{ report, zone, options, busy }} applied={query} onApply={apply}
      onEdit={() => setUnapplied(true)} onReset={() => { setQuery(null); setPage(1); setError(null); setUnapplied(false); setReset(reset + 1) }} />
    {!query && <p className="muted">Generate a preview to see results and download the report.</p>}
    {query && !data && !result.error && <Skeleton label="Preparing report preview…" />}
    {result.error?.status === 400 ? <FormError error={result.error} /> : result.error && <EventError error={result.error}
      retry={() => page === 1 ? result.reload() : setPage(1)} />}
    {data && unapplied && <Alert tone="info">The preview and downloads still use the previously applied filters. Generate a preview to apply your changes.</Alert>}
    {data && <ReportPreview {...{ data, page, busy, error, formatInProgress, download }} onPage={setPage} />}
  </section>
}

function ReportValue({ label, value, timezone }) {
  if (value == null || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (pointFields.test(label.replaceAll('_', ' '))) return <PointsAmount {...{ value }} signed={label === 'Points'} />
  if ((label === 'Type' || label === 'Organization type' || label === 'Status') && typeof value === 'string') {
    return transactionKinds[value] || activityTypes[value] || activityStates[value] || title(value)
  }
  if (typeof value === 'string' && (dateFields.test(label) || ['from', 'through'].includes(label))) {
    if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return <time dateTime={value}>{formatPortalDate(value)}</time>
    if (!/^\d{4}-\d{2}-\d{2}T/u.test(value)) return value
    // Preview timestamps are serialized as zone-local wall times.
    const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
    return <time dateTime={value}>{formatActivityTime(hasOffset ? value : value + 'Z', hasOffset ? timezone : 'UTC')}</time>
  }
  return value
}

function ReportPreview({ data, page, onPage, busy, error, formatInProgress, download }) {
  const columns = data.columns.map((label, index) => ({
    key: String(index), label, numeric: pointFields.test(label) || /^(?:Rank|Reports|Approved|Rejected|Late|Net points|.*(?: %| count| places))$/iu.test(label), render: ({ cells }) => <ReportValue {...{ label }} value={cells[index]} timezone={data.timezone} />,
  })).filter(({ label }) => !['Code', 'Reference'].includes(label))
  const rowHeader = columns.find((column) => ['Organization', 'Title', 'Event', 'Wing', 'Status'].includes(column.label)) || columns[0]
  if (rowHeader) rowHeader.rowHeader = true
  return <section className="stack">
    <Card className="stack compact-stack">
      <SectionHeader title="Report preview" description={`${data.count.toLocaleString('en-IN')} results · ${data.timezone}`} />
      <p className="muted">{data.count ? `Showing ${data.results.length} rows on page ${page}. Downloads include all matching rows within the export limit.` : 'No rows match the applied filters.'}</p>
      <dl className="detail-grid">{Object.entries(data.filters).map(([key, value]) =>
        <div key={key}><dt>{title(key)}</dt><dd><ReportValue label={key} value={value} /></dd></div>)}</dl>
      {Object.keys(data.summary).length > 0 && <details className="metric-details"><summary>Report totals and scope</summary>
        <dl className="detail-grid">{Object.entries(data.summary).map(([label, value]) =>
          <div key={label}><dt>{title(label)}</dt><dd><ReportValue {...{ label, value }} /></dd></div>)}</dl>
      </details>}
      {data.rank_scope && <LeaderboardScope scope={data.rank_scope} />}
      {data.definitions.length > 0 && <details className="metric-details"><summary>Report definitions</summary><ul className="stack compact-stack">
        {data.definitions.map((value) => <li key={value}>{value}</li>)}</ul></details>}
      {data.count > data.limit && <Alert tone="warning">Narrow the filters to {data.limit.toLocaleString('en-IN')} rows or fewer to download.</Alert>}
      <FormError {...{ error }} />
      <div className="actions" aria-label="Download report">
        <Button tone="secondary" icon={Download} busy={formatInProgress === 'pdf'} disabled={busy || data.count > data.limit} onClick={() => download('pdf')}>Download PDF</Button>
        <Button tone="outline" icon={FileSpreadsheet} busy={formatInProgress === 'xlsx'} disabled={busy || data.count > data.limit} onClick={() => download('xlsx')}>Download Excel</Button>
      </div>
    </Card>
    {data.results.length === 0 ? <EmptyState title="No report rows on this page" /> : <Card className="directory office-report-table">
      <DataTable label={data.title} rows={data.results.map((cells, id) => ({ id, cells }))} {...{ columns }} />
      <Pagination {...data} {...{ page }} onChange={onPage} />
    </Card>}
  </section>
}

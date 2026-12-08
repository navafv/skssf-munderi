import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { activityLink } from '../components/ActivityParts'
import { AnalyticsChart } from '../components/AnalyticsChart'
import { EventError } from '../components/EventParts'
import { analyticsDimensions, LeaderboardScope } from '../components/points/Leaderboard'
import { LedgerSummary, PointsAmount } from '../components/points/LedgerPresentation'
import { PointsChoice } from '../components/points/PointsChoices'
import { Alert, Button, Card, DataTable, DateRange, EmptyState, FilterBar, OptionList, PageHeader, SectionHeader, Select,
  Skeleton, TextLink } from '../components/ui'
import { competitions, ledgerRoot, organizationKinds, queryValues } from '../lib/points'
import { useData } from '../lib/useData'

export { RankingsPage } from '../components/points/Leaderboard'

const endpoint = 'analytics/options/'
const dimensions = ['reporting_year', 'wing', 'event', 'from', 'through']
const attribution = { historical: 'Historical attribution', current: 'Current membership' }
const present = (value) => value != null ? value : '—'
const percent = (value) => value == null ? '—' : `${value}%`
const formValues = (form) => [...new FormData(form)].filter(([, value]) => value !== '')

function Result({ result, label, children }) {
  if (result.error) return <EventError error={result.error} retry={result.reload} />
  if (!result.data) return <Skeleton {...{ label }} />
  return children(result.data)
}

function SummaryValues({ values }) {
  return <dl className="performance-values">{values.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{present(value)}</dd></div>)}</dl>
}

function PerformanceFilters({ params, zone, scope }) {
  const { data: options, error, reload } = useData(endpoint)
  const [kind, setKind] = useState(params.scope || '')
  const [organization, setOrganization] = useState(params.organization || '')
  return <>
    {error && <EventError {...{ error }} retry={reload} />}
    {analyticsDimensions.map(([key, label]) =>
      <PointsChoice key={key} name={key} lookup={key} {...{ label, options, endpoint }} initial={params[key]} />)}
    {zone && !scope && <>
      <Select name="scope" label="Organization scope" value={kind} onChange={(event) => { setKind(event.target.value); setOrganization('') }}>
        <option value="">All organizations</option><OptionList entries={competitions} />
        <option value="parent">Units by parent Cluster</option>
      </Select>
      {kind && <ActivityChoice name="organization" label={kind === 'unit' ? 'Unit' : 'Cluster'} lookup={kind === 'parent' ? 'cluster' : kind}
        {...{ options, endpoint }} value={organization} onChange={setOrganization} required={kind === 'parent'} />}
      {kind === 'parent' && <Select name="parentage" label="Cluster attribution" defaultValue={params.parentage || 'historical'}>
        <OptionList entries={attribution} />
      </Select>}
    </>}
    <DateRange label="Date range" from={{ name: 'from', defaultValue: params.from }} through={{ name: 'through', defaultValue: params.through }} />
    <Select name="interval" label="Trend interval" defaultValue={params.interval || 'months'}>
      <option value="months">Monthly</option><option value="years">Annual</option>
    </Select>
    <Button type="submit" tone="secondary">Apply filters</Button>
  </>
}

function ParticipationPanel({ groups }) {
  return <section className="stack compact-stack">
    <SectionHeader title="Assigned-event participation" />
    <div className="performance-participation">{Object.entries(groups).map(([kind, row]) =>
      <Card className="stack compact-stack" key={kind}>
        <SectionHeader title={competitions[kind]} as="h3" />
        <p className="performance-completion"><strong>{percent(row.completion_rate)}</strong> completion rate</p>
        <p>{row.completed} of {row.eligible} eligible assignments received a report.</p>
        <details className="metric-details"><summary>Assignment details</summary>
          <SummaryValues values={[
            ['Assigned places', row.assigned], ['Active assignments', row.live], ['Outstanding', row.outstanding],
            ['Withdrawn organizations', row.withdrawn_only], ['Withdrawal records', row.withdrawals],
            ['Reports across all assignments', row.reported], ['Organization participation', percent(row.participation_rate)],
          ]} />
        </details>
      </Card>)}</div>
  </section>
}

function PerformanceTrends({ data }) {
  const [view, setView] = useState('points')
  const series = {
    points: ['Net points by posting date', 'Includes awards, manual changes and reversals.'],
    approvals: ['Approved activities by award date', 'Counts currently approved reports by award date.'],
    submissions: ['Reports by first submission', 'Counts each report at its first submission.'],
    activities: ['Activities by start date', 'Uses dates from the current submitted revision.'],
    wings: ['Net points by Wing', 'Shows the Wings returned by the filtered performance summary.'],
  }
  const [title, description] = series[view]
  return <section className="stack compact-stack">
    <SectionHeader title="Trends" />
    <div className="performance-series-control"><Select label="Measure" value={view} onChange={(event) => setView(event.target.value)}>
      <OptionList entries={{ points: 'Net points', approvals: 'Approved activities', submissions: 'Reports', activities: 'Activity dates', wings: 'Points by Wing' }} />
    </Select></div>
    {view === 'wings'
      ? <AnalyticsChart {...{ title, description }} rows={data.wings} field="points" />
      : <AnalyticsChart {...{ title, description }} variant="line" rows={data.trend} field={view} />}
  </section>
}

function PerformanceSummary({ data, zone, params, scope }) {
  const standings = Object.values(data.rankings).find((row) => row.rank_scope)
  const ledgerQuery = Object.fromEntries(dimensions.filter((key) => params[key]).map((key) => [key, params[key]]))
  if (scope) ledgerQuery[scope.kind] = scope.id
  else if (zone && ['cluster', 'unit'].includes(params.scope)) ledgerQuery.organization_type = params.scope
  const scopedOrganization = zone && scope
  return <>
    <Card className="stack compact-stack">
      <SectionHeader title={data.organization || 'Performance overview'}
        description={params.scope === 'parent' ? `Unit activity and points · ${attribution[params.parentage || 'historical']}` : undefined} />
      <SummaryValues values={[
        ['Net points', <PointsAmount value={data.points.net} />],
        ...(standings ? [['Current eligible rank', standings.own?.rank ?? 'Outside cohort']] : []),
        ['Approved activities', data.summary.approved], ['Approval rate', percent(data.summary.approval_rate)],
      ]} />
      <div className="actions">
        {params.scope !== 'parent' && <Button tone="outline" to={ledgerRoot(zone) + '?' + queryValues({ ...ledgerQuery, view: 'transactions' })}>
          View points transactions
        </Button>}
        {scopedOrganization && <Button icon={Plus} to={'/points/adjust?' + queryValues({
          organization_type: scope.kind, organization: scope.id,
        })} state={{ owner: scope.name || data.organization }}>Post adjustment</Button>}
      </div>
      {standings?.historical_rank_scope && <details className="metric-details">
        <summary>Historical rank · {standings.historical?.rank ?? 'Outside cohort'}</summary>
        <LeaderboardScope scope={standings.historical_rank_scope} />
      </details>}
      <details className="metric-details"><summary>Report and ledger breakdown</summary>
        <SummaryValues values={[
          ['Submitted reports', data.summary.reports], ['Independent activities', data.summary.independent],
          ['Pending review', data.summary.pending], ['Corrections requested', data.summary.corrections],
          ['Rejected', data.summary.rejected], ['Late submissions', data.summary.late],
        ]} />
        <LedgerSummary summary={data.points} />
        <p className="muted">Approval rate uses approved and rejected reports. Posting dates filter points. First submission dates filter report totals. Event start dates filter participation.</p>
      </details>
    </Card>
    {data.unattributed_assignments > 0 && <Alert tone="warning">
      {data.unattributed_assignments} Unit assignments lack a verified historical parent. They remain in Zone-wide totals.
    </Alert>}
    {data.units?.length > 0 && <section className="stack compact-stack">
      <SectionHeader title="Unit points by selected attribution" description="Up to 12 Units, ordered by net points." />
      <Card className="directory"><DataTable label="Unit points" rows={data.units} columns={[
        { key: 'label', label: 'Unit', rowHeader: true, render: (row) => <TextLink to={`/units/${row.id}?tab=performance`}>{row.label}</TextLink> },
        { key: 'value', label: 'Net points', render: (row) => <PointsAmount value={row.value} /> },
      ]} /></Card>
    </section>}
    <ParticipationPanel groups={data.participation} />
    <PerformanceTrends {...{ data }} />
    {data.recent?.length > 0 && <section className="stack compact-stack"><SectionHeader title="Recent approvals" />
      <ul className="performance-recent">{data.recent.map((row) => <li key={row.id}><TextLink to={activityLink(row.id, zone)}>
        {row.current_revision__content__title || 'Approved activity'}
      </TextLink></li>)}</ul>
    </section>}
  </>
}

function Compare() {
  const { data: options, error, reload } = useData(endpoint)
  const [kind, setKind] = useState('cluster')
  const [search, setSearch] = useState(null)
  const [warning, setWarning] = useState('')
  const result = useData(search ? 'analytics/compare/?' + search : null)
  const saved = new URLSearchParams(search || '')
  const selectedOrganizations = saved.getAll('organizations')
  const columns = [
    { key: 'label', label: 'Organization', rowHeader: true },
    { key: 'net', label: 'Net points', render: (row) => <PointsAmount value={row.net} /> },
    { key: 'approved', label: 'Approved activities' },
    { key: 'participation', label: 'Completion rate', render: (row) => percent(row.participation.completion_rate) },
  ]
  return <section className="stack compact-stack">
    <SectionHeader title="Compare organizations" description="Select two to four organizations of the same type." />
    <FilterBar label="Comparison filters" mobileSheet collapsible onSubmit={(event) => {
      event.preventDefault()
      const params = new URLSearchParams(formValues(event.currentTarget))
      const ids = params.getAll('organizations')
      if (new Set(ids).size < 2 || ids.length !== new Set(ids).size) { setWarning('Select at least two different organizations.'); return false }
      setWarning(''); setSearch(params.toString())
    }}>
      {warning && <Alert tone="warning">{warning}</Alert>}
      {error && <EventError {...{ error }} retry={reload} />}
      <Select name="kind" label="Organization type" value={kind} onChange={(event) => {
        setKind(event.target.value); setSearch(null); setWarning('')
      }}><OptionList entries={organizationKinds} /></Select>
      {[1, 2, 3, 4].map((index) => <ActivityChoice key={kind + index} name="organizations" label={`Organization ${index}`}
        lookup={kind} {...{ options, endpoint }} required={index <= 2} defaultValue={selectedOrganizations[index - 1]} />)}
      {analyticsDimensions.map(([key, label]) => <PointsChoice key={key} name={key} lookup={key} {...{ label, options, endpoint }} initial={saved.get(key) || ''} />)}
      <DateRange label="Dates" from={{ name: 'from', defaultValue: saved.get('from') || '' }}
        through={{ name: 'through', defaultValue: saved.get('through') || '' }} />
      <Button type="submit">Compare</Button>
    </FilterBar>
    {!search ? <EmptyState title="Choose organizations to compare" /> :
      <Result {...{ result }} label="Loading comparison…">{({ results }) => <>
        <Card className="directory"><DataTable label="Organization comparison" rows={results} {...{ columns }} /></Card>
        <AnalyticsChart title="Net points comparison" rows={results} field="net" />
      </>}</Result>}
  </section>
}

function PerformanceWorkspace({ zone, scope, year }) {
  const base = scope ? { scope: scope.kind, organization: scope.id } : year ? { reporting_year: year } : {}
  const [params, setParams] = useState(base)
  const [view, setView] = useState('summary')
  const result = useData(view === 'summary' ? 'analytics/summary/?' + queryValues(params) : null)
  const selected = scope || (zone && params.organization && Object.hasOwn(organizationKinds, params.scope)
    ? { id: params.organization, kind: params.scope, name: result.data?.organization } : null)
  const chips = ['reporting_year', 'wing', 'event', 'from', 'through', ...(scope ? [] : ['scope', 'organization']), 'interval']
    .filter((key) => params[key] && params[key] !== 'months').map((key) => ({
      key, label: { reporting_year: 'Reporting year', wing: 'Wing', event: 'Event', from: 'From', through: 'Through',
        scope: 'Scope', organization: 'Organization', interval: 'Interval' }[key],
      value: ['from', 'through', 'interval'].includes(key) ? params[key] : params[key] === 'unassigned' ? 'Unassigned' : 'Selected',
    }))
  return <>
    {zone && !scope && <div className="actions" role="group" aria-label="Performance views">
      <Button tone="outline" aria-pressed={view === 'summary'} onClick={() => setView('summary')}>Overview</Button>
      <Button tone="outline" aria-pressed={view === 'compare'} onClick={() => setView('compare')}>Compare organizations</Button>
    </div>}
    {view === 'compare' ? <Compare /> : <>
      {scope?.kind === 'cluster' && <div className="performance-series-control">
        <Select label="Performance scope" value={params.scope === 'cluster' ? 'cluster' : params.parentage} onChange={(event) => {
          const value = event.target.value
          setParams({ ...params, scope: value === 'cluster' ? 'cluster' : 'parent', parentage: value === 'cluster' ? undefined : value })
        }}>
          <option value="cluster">Cluster performance</option><option value="historical">Units · Historical attribution</option>
          <option value="current">Units · Current membership</option>
        </Select>
      </div>}
      <FilterBar label="Performance filters" mobileSheet collapsible activeFilters={chips}
        onClear={() => setParams(scope ? { scope: params.scope, organization: scope.id, parentage: params.parentage } : {})}
        onSubmit={(event) => {
          event.preventDefault()
          setParams({ ...Object.fromEntries(formValues(event.currentTarget)), ...(scope && {
            scope: params.scope, organization: scope.id, parentage: params.parentage,
          }) })
        }}><PerformanceFilters {...{ params, zone, scope }} /></FilterBar>
      <Result {...{ result }} label="Loading performance…">{(data) =>
        <PerformanceSummary {...{ data, zone, params }} scope={params.scope === 'parent' ? null : selected} />}
      </Result>
    </>}
  </>
}

export function AnalyticsPage({ zone = false, scope }) {
  const [params] = useSearchParams()
  const raw = params.get('reporting_year')
  const year = raw && /^(?:[1-9][0-9]{0,18}|unassigned)$/u.test(raw) ? raw : ''
  return <section className="stack points-workspace">
    {!scope && <PageHeader title={zone ? 'Performance' : 'My performance'} />}
    <PerformanceWorkspace key={scope ? scope.kind + '-' + scope.id : year} {...{ zone, scope, year }} />
  </section>
}

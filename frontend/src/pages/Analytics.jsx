import { lazy, Suspense, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { activityLink, activityStates } from '../components/ActivityParts'
import { EventError } from '../components/EventParts'
import { Badge, Button, Card, DataTable, DateInput, EmptyState, FilterBar, Input, PageHeader,
  Pagination, SearchField, SectionHeader, Select, Skeleton, StatCard } from '../components/ui'
import { useAuth } from '../lib/auth'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'

const Chart = lazy(() => import('../components/AnalyticsChart').then((module) => ({ default: module.AnalyticsChart })))

function AnalyticsChart(props) {
  return <Suspense fallback={<Skeleton label="Loading chart…" />}><Chart {...props} /></Suspense>
}

const endpoint = 'analytics/options/'
const roles = { cluster: 'Clusters', unit: 'Units' }
const dimensions = [['term', 'Committee term'], ['reporting_period', 'Reporting period'],
  ['wing', 'Wing'], ['category', 'Category'], ['event', 'Assigned event']]
const monthNames = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' })
const counts = { reports: 'Submitted reports', independent: 'Independent activities', pending: 'Pending review',
  corrections: 'Correction requested', approved: 'Approved', rejected: 'Rejected', late: 'Late submissions', approval_rate: 'Approval rate' }
const balances = { awards: 'Points awarded', additions: 'Manual bonuses', deductions: 'Manual deductions', reversals: 'Reversed points', net: 'Net points' }
const participation = { assigned: 'Assigned places', live: 'Active assignments', withdrawn_only: 'Withdrawn organizations',
  withdrawals: 'Withdrawal records', eligible: 'Eligible places', reported: 'Places with a report', completed: 'Eligible places with a report',
  outstanding: 'Outstanding places', completion_rate: 'Completion rate', participation_rate: 'Organization participation' }
const metric = (key, value) => value == null ? '—' : key.endsWith('_rate') ? `${value}%` : value
const formValues = (form) => [...new FormData(form)].filter(([, value]) => value !== '')
const encode = (params) => new URLSearchParams(Array.isArray(params) ? params : Object.entries(params).filter(([, value]) => value != null)).toString()

function transactionWindow(scope) {
  if (!scope) return undefined
  if (scope.from && scope.through) return `Transactions from ${scope.from} through ${scope.through} · ${scope.timezone}`
  if (scope.from) return `Transactions from ${scope.from} · ${scope.timezone}`
  if (scope.through) return `Transactions through ${scope.through} · ${scope.timezone}`
  return 'All transaction dates within the selected classifications'
}

function Choices({ options, initial = {} }) {
  const [term, setTerm] = useState(initial.term || '')
  const periods = useData(term ? endpoint + `?filter=reporting_period&term=${term}` : null)
  return <>
    {dimensions.map(([key, label]) => <Choice key={key === 'reporting_period' ? key + term : key}
      lookup={key} name={key} label={label} initial={key === 'reporting_period' && term !== (initial.term || '') ? '' : initial[key]}
      options={key === 'reporting_period' && term ? periods.data : options}
      queryParams={key === 'reporting_period' && term ? { term } : undefined} onChange={key === 'term' ? setTerm : undefined}
      extra={key === 'wing' ? <option value="general">General activity</option> : null} />)}
    {periods.error && <EventError error={periods.error} retry={periods.reload} />}
  </>
}

function Choice({ initial = '', onChange, ...props }) {
  const [value, setValue] = useState(initial)
  return <ActivityChoice {...props} {...{ endpoint, value }}
    fallbackLabel={props.options?.[props.lookup]?.find((row) => String(row.id) === String(value))?.name}
    onChange={(next, row) => { setValue(next); onChange?.(next, row) }} />
}

function Load({ result, label, children }) {
  if (result.error) return <EventError error={result.error} retry={result.reload} />
  if (!result.data) return <Skeleton {...{ label }} />
  return children(result.data)
}

function Metrics({ items, labels }) {
  return <div className="event-metrics">{Object.entries(labels).map(([key, title]) =>
    <StatCard key={key} title={title} value={metric(key, items[key])} />)}</div>
}

function RankingTable({ rows, kind, own, zone }) {
  if (!rows.length) return <EmptyState title="No organizations match these filters" />
  return <DataTable rows={rows} label={`${roles[kind]} leaderboard`} columns={[
    { key: 'rank', label: 'Rank' },
    { key: 'name', label: 'Organization', rowHeader: true, render: (row) => <div className="analytics-rank-name">
      {row.logo_url && <img src={row.logo_url} alt="" loading="lazy" />}
      <div>{zone ? <Button tone="quiet" to={`/${kind}s/${row.id}?tab=performance`}>{row.name}</Button> : row.name}
        <small>{row.code}</small>{own === row.id && <Badge tone="info">Your organization</Badge>}</div>
    </div> },
    { key: 'points', label: 'Net points' }, { key: 'approved', label: 'Approved activities' }, { key: 'reports', label: 'Reports submitted' },
  ]} />
}

export function RankingsPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const zone = user.role === 'zone'
  const kind = zone ? params.get('kind') || 'cluster' : user.role
  const initial = Object.fromEntries(params)
  const base = Object.fromEntries([...params].filter(([key]) => key !== 'page'))
  const page = Number(params.get('page')) || 1
  const requests = useData('analytics/rankings/?' + encode({ ...initial, kind }))
  const options = useData(endpoint)
  return <section className="stack">
    <PageHeader title={`${roles[kind] || 'Organization'} rankings`}
      actions={<Button to={zone ? '/analytics' : '/performance'} tone="secondary">{zone ? 'Analytics and comparisons' : 'My performance'}</Button>} />
    {zone && <div className="actions">{Object.entries(roles).map(([key, name]) =>
      <Button key={key} to={'/rankings?' + encode({ ...base, kind: key })} tone={kind === key ? 'primary' : 'secondary'}>{name}</Button>)}</div>}
    <Card><details className="metric-details"><summary>How the leaderboard is calculated</summary>
      <p>Ranks use signed ledger totals for one organization type. Equal totals share a rank, with the following rank skipping the tied places.
        Search and display order leave ranks intact. Dates filter points by transaction date and report counts by first submission.
        Use either a date range or a calendar year and optional month. Term and reporting-period filters use the saved attribution.</p>
    </details></Card>
    <FilterBar key={encode(base)} onSubmit={(event) => {
      event.preventDefault(); setParams([['kind', kind], ...formValues(event.currentTarget)])
    }}>
      <SearchField label="Find an organization" name="search" defaultValue={initial.search} maxLength={150} />
      <Select label="Ranking population" name="population" defaultValue={initial.population || 'current'}>
        <option value="current">Currently eligible</option><option value="historical">Historical creation cohort</option></Select>
      <Choices options={options.data} {...{ initial }} />
      <DateInput label="Transaction date from" name="from" defaultValue={initial.from} />
      <DateInput label="Transaction date through" name="through" defaultValue={initial.through} />
      <Input type="number" label="Calendar year (optional)" name="year" min="1900" max="9998" defaultValue={initial.year} />
      <Select label="Month (optional)" name="month" defaultValue={initial.month || ''}><option value="">All months</option>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthNames.format(new Date(Date.UTC(2024, i, 1)))}</option>)}</Select>
      <Select label="Display order" name="sort" defaultValue={initial.sort || 'rank'}>
        <option value="rank">Highest rank</option><option value="name">Organization name</option><option value="points_asc">Lowest points</option>
      </Select>
      <Button type="submit">Apply ranking filters</Button>
    </FilterBar>
    {options.error && <EventError error={options.error} retry={options.reload} />}
    <Load result={requests} label="Loading rankings…">{(data) => <>
      {data.rank_scope && <Card className="stack">
        <SectionHeader title={data.rank_scope.label} description={transactionWindow(data.rank_scope)} />
        <p>{data.rank_scope.definition}{data.rank_scope.cutoff ? ` Cutoff ${data.rank_scope.cutoff}.` : ''}</p>
      </Card>}
      {!zone && <Card className="stack"><SectionHeader title="Your standing" />
        {data.own ? <RankingTable rows={[data.own]} kind={kind} own={data.own.id} /> : <p>Outside the selected ranking population.</p>}</Card>}
      <Card className="directory"><RankingTable rows={data.results} {...{ kind, zone }} own={data.own?.id} />
        <Pagination {...data} {...{ page }} onChange={(next) => setParams({ ...base, page: next })} /></Card>
    </>}</Load>
  </section>
}

function Participation({ groups, event = false }) {
  const chart = Object.entries(groups).filter(([, row]) => row.completion_rate != null)
    .map(([kind, row]) => ({ label: roles[kind], value: row.completion_rate }))
  return <section className="stack">
    <SectionHeader title={event ? 'Event participation' : 'Assigned-event participation'}
      description="Event start dates select the assignments. A finalized assigned-event report counts as received regardless of its first-submission date. Completion counts eligible places with a report. Withdrawals and cancellations exclude places from the denominator. Closed events retain their historical cohort." />
    <AnalyticsChart title="Event completion rates" rows={chart} suffix="%" />
    {Object.entries(groups).map(([kind, row]) => <Card className="stack" key={kind}>
      <SectionHeader title={roles[kind]} /><Metrics items={row} labels={participation} />
    </Card>)}
  </section>
}

function PerformanceCharts({ data }) {
  const review = Object.entries(activityStates).filter(([key]) => key !== 'draft').map(([key, label]) =>
    ({ label, value: data.summary[key === 'correction_requested' ? 'corrections' : key] })).filter((row) => row.value > 0)
  return <div className="dashboard-grid">
    <AnalyticsChart title="Submissions over time" rows={data.trend} field="submissions" description="Grouped by first submission date." />
    <AnalyticsChart title="Approvals over time" rows={data.trend} field="approvals" description="Grouped by the award date of currently approved reports." />
    <AnalyticsChart title="Net points over time" rows={data.trend} field="points" description="Grouped by transaction date, including adjustments and reversals." />
    <AnalyticsChart title="Activities by start date" rows={data.trend} field="activities" description="Uses the start date in each current submitted revision." />
    <AnalyticsChart title="Wing performance" rows={data.wings} field="points" description="Top 20 groups by reports or net points, up to 40 groups. General activities appear when selected." />
    <AnalyticsChart title="Category distribution" rows={data.categories} field="reports" description="Top 20 groups by reports or net points, up to 40 groups." />
    <AnalyticsChart title="Review status distribution" rows={review} />
  </div>
}

function PerformanceBody({ data, zone, scope, params }) {
  const links = zone ? '/points' : '/my-points'
  const pointsFilters = Object.fromEntries(['wing', 'category', 'term', 'reporting_period', 'event', 'from', 'through'].filter((key) => params[key]).map((key) => [key, params[key]]))
  if (scope?.kind && scope.id) pointsFilters[scope.kind] = scope.id
  return <div className="stack">
    {Object.entries(data.rankings).map(([kind, standings]) => <div className="event-metrics" key={kind}>
      <StatCard title="Rank among currently eligible organizations" value={standings.own?.rank ?? '—'} detail={transactionWindow(standings.rank_scope)} />
      {standings.historical_rank_scope && <>
        <StatCard title="Historical creation-cohort rank" value={standings.historical?.rank ?? '—'} detail={transactionWindow(standings.historical_rank_scope)} />
        <p>Cutoff {standings.historical_rank_scope.cutoff}. {standings.historical_rank_scope.definition}</p>
      </>}
    </div>)}
    <Metrics items={data.summary} labels={counts} /><Metrics items={data.points} labels={balances} />
    <Participation groups={data.participation} />
    <PerformanceCharts {...{ data }} />
    {data.recent?.length > 0 && <Card className="stack"><SectionHeader title="Recent approved activities" />
      <ul>{data.recent.map((row) => <li key={row.id}><Button tone="quiet" to={activityLink(row.id, zone)}>
        {row.current_revision__content__title || row.reference_code}</Button></li>)}</ul>
    </Card>}
    {(!zone || scope) && <div><Button tone="secondary" to={links + '?' + encode(pointsFilters)}>Open points transaction history</Button></div>}
  </div>
}

function SupplementalOrgChoice({ options, initial }) {
  const [kind, setKind] = useState(initial.scope || '')
  const [id, setId] = useState(initial.organization || '')
  const [parentage, setParentage] = useState(initial.parentage || 'historical')
  return <>
    <Select label="Organization scope" name="scope" value={kind} onChange={(event) => { setKind(event.target.value); setId('') }}>
      <option value="">All organizations</option><option value="cluster">Clusters</option><option value="unit">Units</option>
      <option value="parent">Units of a selected Cluster</option>
    </Select>
    {kind && <ActivityChoice name="organization" lookup={kind === 'parent' ? 'cluster' : kind}
      label={kind === 'unit' ? 'Unit' : 'Cluster'} {...{ endpoint, options }} value={id} onChange={setId} required={kind === 'parent'} />}
    {kind === 'parent' && <Select label="Cluster attribution" name="parentage" value={parentage} onChange={(event) => setParentage(event.target.value)}>
      <option value="historical">Historical attribution</option><option value="current">Current membership</option>
    </Select>}
  </>
}

export function AnalyticsPage({ zone = false, scope }) {
  return <section className="stack">
    {!scope && <PageHeader title={zone ? 'Zone Analytics' : 'My Performance'}
      actions={<Button tone="secondary" to="/rankings">Rankings</Button>} />}
    <PerformanceWorkspace key={scope ? `${scope.kind}-${scope.id}` : String(zone)} {...{ zone, scope }} />
  </section>
}

function PerformanceWorkspace({ zone, scope }) {
  const [params, setParams] = useState(scope ? { scope: scope.kind, organization: scope.id } : {})
  const [view, setView] = useState('performance')
  const options = useData(endpoint)
  const result = useData(view === 'performance' ? 'analytics/performance/?' + encode(params) : null)
  const chosen = scope || (params.organization && ['unit', 'cluster'].includes(params.scope) ? { kind: params.scope, id: params.organization } : null)
  return <>
    {zone && !scope && <div className="actions">
      <Button tone={view === 'performance' ? 'primary' : 'secondary'} onClick={() => setView('performance')}>Performance overview</Button>
      <Button tone={view === 'compare' ? 'primary' : 'secondary'} onClick={() => setView('compare')}>Compare organizations</Button>
    </div>}
    {options.error && <EventError error={options.error} retry={options.reload} />}
    {view === 'compare' ? <Compare options={options.data} /> : <>
      <FilterBar key={encode(params)} onSubmit={(event) => {
        event.preventDefault()
        setParams({ ...Object.fromEntries(formValues(event.currentTarget)), ...(scope ? { scope: params.scope, organization: scope.id, parentage: params.parentage } : {}) })
      }}>
        <Choices options={options.data} initial={params} />
        {zone && !scope && <SupplementalOrgChoice options={options.data} initial={params} />}
        <DateInput label="From" name="from" defaultValue={params.from} />
        <DateInput label="Through" name="through" defaultValue={params.through} />
        <Select label="Trend interval" name="interval" defaultValue={params.interval || 'months'}>
          <option value="months">Monthly</option><option value="years">Annual</option>
        </Select>
        <Button type="submit">Apply analytics filters</Button>
      </FilterBar>
      {scope?.kind === 'cluster' && <div className="actions">
        <Button tone="quiet" onClick={() => setParams({ ...params, scope: 'parent', parentage: 'historical' })}>Units by historical attribution</Button>
        <Button tone="quiet" onClick={() => setParams({ ...params, scope: 'parent', parentage: 'current' })}>Units currently in this Cluster</Button>
        <Button tone="quiet" onClick={() => setParams({ ...params, scope: 'cluster', parentage: undefined })}>Cluster performance</Button>
      </div>}
      <Card><p>Approval rate divides approved reports by all approved or rejected reports. Each report counts once. Date filters apply to first submissions
        for report statistics, transaction dates for points and rankings, event starts for participation, and submitted revision start dates for the activity-date chart.
        In historical Cluster views, participation uses the saved assignment parent, while activity statistics use the saved submission parent.</p></Card>
      <Load {...{ result }} label="Loading performance…">{(data) => <>
        {data.organization && <SectionHeader title={data.organization}
          description={params.scope === 'parent' ? `Unit comparison · ${params.parentage === 'current' ? 'current membership' : 'historical attribution'}` : undefined} />}
        {data.unattributed_assignments > 0 && <Card><p>{data.unattributed_assignments} legacy Unit assignment records in the filtered Zone scope lack a verified historical parent ID. Their participation remains in Zone-wide totals.</p></Card>}
        {data.units && <><AnalyticsChart title="Unit points by selected attribution" rows={data.units} />
          <div className="actions">{data.units.map((unit) => <Button key={unit.id} tone="quiet"
            to={`/units/${unit.id}?tab=performance`}>{unit.label}</Button>)}</div></>}
        <PerformanceBody {...{ data, zone, params }} scope={params.scope === 'parent' ? null : chosen} />
      </>}</Load>
    </>}
  </>
}

function Compare({ options }) {
  const [kind, setKind] = useState('cluster')
  const [query, setQuery] = useState(null)
  const result = useData(query ? 'analytics/compare/?' + query : null)
  return <section className="stack">
    <SectionHeader title="Compare organizations" description="Compare two to four organizations of the same type. The selected subset does not change official rankings." />
    <FilterBar onSubmit={(event) => {
      event.preventDefault(); setQuery(encode(formValues(event.currentTarget)))
    }}>
      <Select name="kind" label="Organization type" value={kind} onChange={(event) => { setKind(event.target.value); setQuery(null) }}>
        {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select>
      {[1, 2, 3, 4].map((index) => <Choice key={kind + index} lookup={kind} name="organizations" label={`Organization ${index}`}
        {...{ options }} required={index < 3} />)}
      <Choices {...{ options }} />
      <DateInput label="From" name="from" /><DateInput label="Through" name="through" /><Button type="submit">Compare</Button>
    </FilterBar>
    {query && <Load {...{ result }} label="Loading comparison…">{({ results }) => <div className="dashboard-grid">
      <AnalyticsChart title="Net points comparison" rows={results} field="net" />
      <AnalyticsChart title="Approved activity comparison" rows={results} field="approved" />
      <AnalyticsChart title="Completion rate comparison" suffix="%"
        rows={results.filter((row) => row.participation.completion_rate != null).map((row) => ({ ...row, value: row.participation.completion_rate }))} />
    </div>}</Load>}
  </section>
}

export function EventPerformance({ id }) {
  const result = useData(`analytics/events/${id}/`)
  return <Load {...{ result }} label="Loading event participation…">{(groups) => <>
    <Participation {...{ groups }} event />
    {Object.entries(groups).map(([kind, data]) => <Card className="stack" key={kind}>
      <SectionHeader title={`${roles[kind]} assigned-event outcomes`} description="Report outcomes reflect eligible places. Points show the event ledger." />
      <Metrics items={data} labels={{ reports: 'Reports received', on_time: 'On time', ...Object.fromEntries(
        Object.entries(counts).filter(([key]) => !['reports', 'independent'].includes(key))) }} />
      <Metrics items={data.points} labels={balances} />
    </Card>)}
  </>}</Load>
}

export function DashboardPerformance({ zone = false }) {
  const result = useData('analytics/performance/?dashboard=1')
  const { timezone } = useBranding()
  return <section className="stack">
    <SectionHeader title="Performance" actions={<Button to={zone ? '/analytics' : '/performance'} tone="quiet">View performance analysis</Button>} />
    <Load {...{ result }} label="Loading performance…">{(data) => zone ? <>
      <div className="event-metrics">
        <StatCard title="Ongoing events" value={data.events.ongoing} />
        <StatCard title="Pending review" value={data.summary.pending} />
        <StatCard title="Corrections requested" value={data.summary.corrections} />
        <StatCard title="Net points" value={data.points.net} />
      </div>
      <Card><details className="metric-details"><summary>All event, submission and ledger totals</summary>
        <div className="stack">
          <Metrics items={data.events} labels={{ published: 'Visible published events', ongoing: 'Ongoing events' }} />
          <Metrics items={data.summary} labels={counts} /><Metrics items={data.points} labels={balances} />
        </div>
      </details></Card>
      {Object.entries(data.participation).map(([kind, row]) => <Card className="stack" key={kind}>
        <SectionHeader title={`${roles[kind]} participation`} />
        <Metrics items={row} labels={{ participating: 'Participating organizations', completed: 'Completed places', eligible: 'Eligible places',
          completion_rate: 'Assigned-event completion' }} />
        <RankingTable rows={data.rankings[kind]?.top || []} {...{ kind, zone }} />
      </Card>)}
      <Card className="stack"><SectionHeader title="Upcoming deadlines" />
        {data.deadlines.length ? <ul className="event-deadline-list">{data.deadlines.map((event) => <li key={event.id}>
          <Button tone="quiet" to={`/events/${event.id}`}>{event.title}</Button>
          <time dateTime={event.deadline_at}>{formatActivityTime(event.deadline_at, timezone)}</time>
        </li>)}</ul> : <p>No upcoming deadlines.</p>}
      </Card>
    </> : <>
      {Object.entries(data.participation).map(([kind, row]) => <div className="event-metrics" key={kind}>
        <StatCard title="Current rank" value={data.rankings[kind]?.own?.rank ?? '—'} detail={transactionWindow(data.rankings[kind]?.rank_scope)} />
        <StatCard title="Assigned-event completion" value={metric('completion_rate', row.completion_rate)}
          detail={`${row.completed} completed of ${row.eligible} eligible places`} />
      </div>)}
      <div className="dashboard-grid">
        <AnalyticsChart title="Wing performance" rows={data.wings} field="points" description="Top 20 groups by reports or net points, up to 40 groups." />
        <AnalyticsChart title="Monthly reports" rows={data.trend} field="submissions" />
        <AnalyticsChart title="Monthly net points" rows={data.trend} field="points" />
      </div>
    </>}</Load>
  </section>
}

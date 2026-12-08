import { useState } from 'react'
import { DirectorySearch, useDirectoryQuery } from '../DirectorySearch'
import { EventError } from '../EventParts'
import { Button, Card, DataTable, DateRange, EmptyState, FilterBar, Input, LinkTabs, OptionList, PageHeader, Pagination, Select,
  Skeleton, TextLink } from '../ui'
import { useAuth } from '../../lib/auth'
import { competitions, queryValues } from '../../lib/points'
import { useData } from '../../lib/useData'
import { PointsAmount } from './LedgerPresentation'
import { PointsChoice } from './PointsChoices'

const endpoint = 'analytics/options/'
const orders = { rank: 'Highest rank', name: 'Organization name', points_asc: 'Lowest points' }
const populations = { current: 'Currently eligible', historical: 'Historical creation cohort' }
const months = new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' })
export const analyticsDimensions = [
  ['reporting_year', 'Reporting year'], ['wing', 'Wing'], ['event', 'Assigned event'],
]

export function LeaderboardScope({ scope }) {
  const { population, from, through, cutoff, definition, timezone } = scope
  const dates = from && through ? `${from} through ${through}` : from ? `From ${from}` : through ? `Through ${through}` : null
  return <div className="stack compact-stack">
    <p><strong>{scope.label}</strong>{cutoff && ` · Created by ${cutoff}`}</p>
    {dates && <p className="muted">Transaction dates · {dates} · {timezone}</p>}
    {population === 'historical' && <p className="muted">This cohort uses creation dates. Past suspension, archive and parent eligibility are unavailable.</p>}
    <details className="metric-details">
      <summary>How these standings are calculated</summary>
      <p>{definition}</p>
      <p>Equal points share a rank. The next rank skips the tied places. Search keeps the official ranks. Report counts use first submission dates.</p>
    </details>
  </div>
}

function RankingFilters({ values }) {
  const { data: options, error, reload } = useData(endpoint)
  const [dateMode, setDateMode] = useState(values.year || values.month ? 'calendar' : 'range')
  return <>
    {error && <EventError {...{ error }} retry={reload} />}
    {analyticsDimensions.map(([key, label]) =>
      <PointsChoice key={key} name={key} lookup={key} {...{ label, endpoint, options }} initial={values[key]} />)}
    <Select name="population" label="Ranking population" defaultValue={values.population}><OptionList entries={populations} /></Select>
    <Select label="Date filter" value={dateMode} onChange={(event) => setDateMode(event.target.value)}>
      <option value="range">Posting date range</option><option value="calendar">Calendar year or month</option>
    </Select>
    {dateMode === 'range' ? <DateRange label="Posting dates" from={{ name: 'from', defaultValue: values.from }}
      through={{ name: 'through', defaultValue: values.through }} /> : <>
      <Input label="Calendar year" name="year" type="number" min={1900} max={9998} required defaultValue={values.year} />
      <Select label="Month (optional)" name="month" defaultValue={values.month}><option value="">All months</option>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{months.format(Date.UTC(2024, i, 1))}</option>)}
      </Select>
    </>}
    <Select name="sort" label="Display order" defaultValue={values.sort}><OptionList entries={orders} /></Select>
    <Button type="submit" tone="secondary">Apply filters</Button>
  </>
}

function RankedRows({ data, kind, zone, page, changePage, filtered, clear }) {
  const own = data.own
  const pinned = own && !data.results.some((row) => row.id === own.id)
  const columns = [
    { key: 'rank', label: 'Rank', render: ({ rank }) => <strong className="leaderboard-rank" data-leading={rank <= 3 || undefined}>{rank}</strong> },
    { key: 'name', label: 'Organization', rowHeader: true, render: (row) => <div className="leaderboard-name">
      {zone ? <TextLink to={`/${kind}s/${row.id}?tab=performance`}>{row.name}</TextLink> : row.name}
      {row.id === own?.id && <small className="leaderboard-own-label">Your organization</small>}
    </div> },
    { key: 'points', label: 'Net points', numeric: true, render: (row) => <strong><PointsAmount value={row.points} /></strong> },
    { key: 'reports', label: 'Reports', render: (row) => <span>{row.reports} submitted · {row.approved} approved</span> },
  ]
  return <>
    {!zone && (pinned ? <Card className="leaderboard-pinned">
      <div><strong>Your standing</strong><p>{own.name}</p></div><p>Rank <strong>{own.rank}</strong></p>
      <p><strong><PointsAmount value={own.points} /></strong> points</p>
    </Card> : !own && <p className="muted">Your organization is outside this ranking population.</p>)}
    {data.results.length > 0 ? <Card className="directory leaderboard-table">
      <DataTable label={`${competitions[kind]} leaderboard`} rows={data.results} {...{ columns }} />
      <Pagination {...data} {...{ page }} onChange={changePage} />
    </Card> : <EmptyState title={filtered ? 'No organizations match the filters' : 'No eligible organizations'}
      action={filtered ? <Button tone="outline" onClick={clear}>Clear filters</Button>
        : data.count > 0 && <Button tone="outline" onClick={() => changePage(1)}>Return to first page</Button>} />}
  </>
}

export function RankingsPage() {
  const { user } = useAuth()
  const zone = user.role === 'zone'
  const defaults = {
    ...(zone && { kind: 'cluster' }), reporting_year: '', wing: '', event: '', search: '', page: 1,
    population: 'current', from: '', through: '', year: '', month: '', sort: 'rank',
  }
  const { values, update } = useDirectoryQuery(defaults)
  const kind = zone ? Object.hasOwn(competitions, values.kind) ? values.kind : 'cluster' : user.role
  const result = useData('rankings/?' + queryValues({ ...values, kind }), { delay: values.search.trim() ? 250 : 0 })
  const chips = [
    ['reporting_year', 'Reporting year', values.reporting_year === 'unassigned' ? 'Unassigned' : values.reporting_year && 'Selected'],
    ['wing', 'Wing', values.wing === 'general' ? 'General' : values.wing && 'Selected'],
    ['event', 'Event', values.event && 'Selected'], ['population', 'Population', values.population !== 'current' && populations[values.population]],
    ['from', 'From', values.from], ['through', 'Through', values.through], ['year', 'Calendar year', values.year],
    ['month', 'Month', values.month], ['sort', 'Order', values.sort !== 'rank' && orders[values.sort]],
  ].filter(([, , value]) => value).map(([key, label, value]) => ({ key, label, value }))
  const filtered = Boolean(chips.length || values.search)
  function clearFilters() { update({ ...defaults, ...(zone && { kind }) }) }
  return <section className="stack points-workspace">
    <PageHeader title={`${kind === 'unit' ? 'Unit' : 'Cluster'} rankings`} />
    {zone && <LinkTabs label="Ranking competition" current={kind} items={Object.entries(competitions).map(([key, label]) =>
      ({ id: key, label, to: '/rankings?' + queryValues({ ...values, kind: key, page: null }) }))} />}
    <DirectorySearch label="Find an organization" placeholder="Organization name" value={values.search}
      onSearch={(search) => update({ search, page: 1 })} />
    <FilterBar label="Ranking filters" mobileSheet collapsible activeFilters={chips} onClear={clearFilters} onSubmit={(event) => {
      event.preventDefault()
      update({ ...defaults, ...(zone && { kind }), search: values.search, ...Object.fromEntries(new FormData(event.currentTarget)) })
    }}><RankingFilters {...{ values }} /></FilterBar>
    {result.error && <EventError error={result.error} retry={() => values.page === 1 ? result.reload() : update({ page: 1 })} />}
    {!result.data && !result.error && <Skeleton label="Loading rankings…" />}
    {result.data && <>
      <LeaderboardScope scope={result.data.rank_scope} />
      <RankedRows data={result.data} {...{ kind, zone, filtered }} clear={clearFilters}
        page={values.page} changePage={(page) => update({ page })} />
    </>}
  </section>
}

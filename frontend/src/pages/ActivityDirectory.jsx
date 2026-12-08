import { LayoutGrid, List, Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ActivityBadges, activityLink, activityStates, activityTypes } from '../components/ActivityParts'
import { ActivityChoice } from '../components/ActivityChoice'
import { EventError } from '../components/EventParts'
import { EventCard } from '../components/presentation'
import { AdvancedFilters, Button, Card, DataTable, DateRange, Grid, EmptyState, FilterBar, PageHeader, Pagination, SearchField, Select, Skeleton, StatCard, ViewSwitch } from '../components/ui'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { OptionList } from '../components/ui'

const references = [
  ['wing', 'Wing', 'wings'], ['reporting_year', 'Reporting year', 'years'],
]
const zoneReferences = [['cluster', 'Cluster', 'clusters'], ['unit', 'Unit', 'units'], ['event', 'Assigned event', 'events']]

function ZoneStats({ data }) {
  if (!data) return null
  const labels = { total: 'Finalized submissions', pending: 'Pending review', under_review: 'Under review',
    correction_requested: 'Corrections requested', resubmitted: 'Resubmitted', approved: 'Approved',
    rejected: 'Rejected', late: 'Late submissions' }
  return <div className="event-metrics">{Object.entries(labels).map(([key, title]) =>
    <StatCard key={key} {...{ title }} value={data[key]} />)}</div>
}

export function ActivityDirectoryPage({ zone = false }) {
  const [params] = useSearchParams()
  const rawStatus = params.get('status')
  const state = rawStatus === 'all' ? '' : (rawStatus === 'pending' || Object.hasOwn(activityStates, rawStatus)) ? rawStatus : zone ? 'pending' : ''
  const eventScope = params.get('event') || ''
  const kind = params.get('organization_type')
  const activityType = params.get('activity_type') === 'assigned' ? 'assigned' : ''
  const scope = /^[1-9][0-9]{0,17}$/u.test(eventScope) ? eventScope : ''
  const organizationType = zone && ['cluster', 'unit'].includes(kind) ? kind : ''
  const options = useData('activities/options/')
  return <ActivityDirectory key={`${zone}-${state}-${scope}-${organizationType}-${activityType}`}
    {...{ zone, state, options, scope, organizationType, initialType: activityType }} />
}

function ActivityDirectory({ zone, state, options, scope, organizationType, initialType }) {
  const { timezone } = useBranding()
  const [mode, setMode] = useState('cards')
  const [filters, setFilters] = useState({ page: 1, status: state, ...(scope && { event: scope }),
    ...(organizationType && { organization_type: organizationType }), ...(initialType && { activity_type: initialType }) })
  const [activityType, setActivityType] = useState(initialType)
  const [eventId, setEventId] = useState(scope)
  const [sort, setSort] = useState('-updated_at')
  const independent = activityType === 'independent'
  const { data, error, reload } = useData('activities/?' + new URLSearchParams({ ...filters, ...(zone ? { include: 'summary' } : {}) }))
  const columns = [
    { key: 'title', label: 'Activity', rowHeader: true, sortable: true, render: (row) => <>
      <Button to={activityLink(row.id, zone)} tone="quiet">{row.title || 'Untitled activity'}</Button><small>{row.reference_code}</small>
    </> },
    ...(zone ? [{ key: 'organization', label: 'Organization', render: (row) => <>
      {row.organization.name} · {row.organization.kind}<small>{row.organization.parent_cluster_name}</small>
    </> }] : []),
    { key: 'classification', label: 'Classification', render: (row) => <>
      {row.wing_name || 'General'}<small>{row.reporting_year_name || 'Unassigned reporting year'}</small>
    </> },
    { key: 'event', label: 'Assigned event', render: (row) => row.event_title || '—' },
    { key: 'submitted_at', label: 'Submitted', render: (row) => row.submitted_at ? formatActivityTime(row.submitted_at, timezone) : '—' },
    { key: 'status', label: 'Status', render: (row) => <ActivityBadges activity={row} /> },
  ]
  function sortByColumn(key, direction) {
    const next = direction === 'desc' ? `-${key}` : key
    setSort(next)
    setFilters((current) => ({ ...current, sort: next, page: 1 }))
  }

  return <section className="stack">
    <PageHeader title={zone ? 'Activity Review' : 'My Activities'}
      description={zone ? 'Review finalized reports and evidence from Cluster and Unit organizations.' : 'Event reports and independent activities for your organization.'}
      actions={!zone && <Button to="/my-activities/new" icon={Plus}>Report an independent activity</Button>} />
    {zone && scope && <Button to={`/events/${scope}?tab=performance`} tone="secondary">Back to event participation</Button>}
    {zone && <ZoneStats data={data?.summary} />}
    {options.error && <EventError error={options.error} retry={options.reload} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), ...(zone && scope && { event: scope }), page: 1 })
    }}>
      <SearchField name="search" label="Search activities" placeholder="Title, event or reference code" maxLength={150} />
      <Select name="activity_type" label="Activity type" value={activityType} onChange={(event) => {
        const next = event.target.value
        setActivityType(next)
        if (!zone && next === 'independent') setEventId('')
      }}><option value="">All types</option><OptionList entries={activityTypes} /></Select>
      {!zone && <ActivityChoice name="event" label="Assigned event" endpoint="activities/" queryParams={{ include: "event_choices" }} paginated
        emptyLabel="All events" value={eventId} onChange={setEventId} disabled={independent}
        hint={independent ? 'Independent activities do not have an assigned event.' : undefined} />}
      <Select name="status" label="Status" defaultValue={state}><option value="">All statuses</option>
        <option value="pending">Pending review queue</option>
        <OptionList entries={zone ? Object.fromEntries(Object.entries(activityStates).filter(([key]) => key !== 'draft')) : activityStates} />
      </Select>
      <AdvancedFilters>
        {[...references, ...(zone ? zoneReferences : [])].map(([name, label, lookup]) => <ActivityChoice key={name}
          {...{ name, label, lookup }} options={options.data} extra={name === 'wing' ? <option value="general">General activity</option> :
            name === 'reporting_year' ? <option value="unassigned">Unassigned</option> : null} />)}
        {zone && <>
          <Select name="organization_type" label="Organization type" defaultValue={organizationType}><option value="">Both types</option><option value="cluster">Cluster</option><option value="unit">Unit</option></Select>
          <Select name="late" label="Timeliness"><option value="">All submissions</option><option value="yes">Late</option><option value="no">On time</option></Select>
          <DateRange label="Submission dates" from={{ name: "submitted_from" }} through={{ name: "submitted_to" }} /></>}
      </AdvancedFilters>
      <Select name="sort" label="Sort by" value={sort} onChange={(event) => setSort(event.target.value)}><OptionList entries={{ '-updated_at': 'Recently updated', '-submitted_at': 'Latest submitted',
        submitted_at: 'Earliest submitted', '-start_date': 'Latest activity date', title: 'Title A–Z', '-title': 'Title Z–A' }} /></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    <ViewSwitch label="Activity view" value={mode} onChange={setMode}
      choices={[{ value: 'cards', label: 'Cards', icon: LayoutGrid }, { value: 'table', label: 'Table', icon: List }]} />
    {error && <EventError error={error} retry={() => filters.page === 1 ? reload() : setFilters((old) => ({ ...old, page: 1 }))} />}
    {!data && !error && <Skeleton label="Loading activities…" />}
    {data?.count === 0 && <EmptyState title="No matching activities" />}
    {data?.results.length > 0 && <>
      {mode === 'table' ? <Card className="directory"><DataTable label={zone ? 'Submitted activities' : 'My activities'} rows={data.results} {...{ columns }} onSort={sortByColumn}
        sort={['title', '-title'].includes(filters.sort) ? { key: 'title', direction: filters.sort === 'title' ? 'asc' : 'desc' } : undefined} /></Card>
        : <Grid variant="records">{data.results.map((row) => <EventCard key={row.id}
          title={row.title || 'Untitled activity'} dateTime={row.start_date}
          dateLabel={row.start_date} status={<ActivityBadges activity={row} />}
          image={row.cover ? { src: row.cover.thumbnail || row.cover.url, alt: row.cover.caption || 'Activity cover' } : null}
          action={<div className="stack">
            <p className="muted">{[row.reference_code, row.organization?.name, row.event_title].filter(Boolean).join(' · ')}</p>
            <div className="actions"><small className="muted">{row.wing_name || 'General'}</small>
              <Button to={activityLink(row.id, zone)} tone="secondary">Open activity</Button></div>
          </div>} />)}</Grid>}
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((old) => ({ ...old, page }))} />
    </>}
  </section>
}

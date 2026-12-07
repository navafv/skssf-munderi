import { LayoutGrid, List, Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ActivityBadges, activityLink, activityStates, activityTypes } from '../components/ActivityParts'
import { ActivityChoice } from '../components/ActivityChoice'
import { EventError } from '../components/EventParts'
import { EventCard } from '../components/presentation'
import { Badge, Button, Card, DataTable, DateInput, EmptyState, FilterBar, PageHeader, Pagination, SearchField, Select, Skeleton, StatCard, ViewSwitch } from '../components/ui'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { OptionList } from '../components/ui'

const references = [
  ['wing', 'Wing', 'wings'], ['category', 'Category', 'categories'],
  ['term', 'Committee term', 'terms'], ['reporting_period', 'Reporting period', 'periods'],
]
const zoneReferences = [['cluster', 'Cluster', 'clusters'], ['unit', 'Unit', 'units'], ['event', 'Assigned event', 'events']]

function ZoneStats() {
  const { data, error, reload } = useData('activities/zone/statistics/')
  if (error) return <EventError error={error} retry={reload} />
  if (!data) return <Skeleton label="Loading submission statistics…" />
  const labels = { total: 'Finalized submissions', pending: 'Pending review', under_review: 'Under review',
    correction_requested: 'Corrections requested', resubmitted: 'Resubmitted', approved: 'Approved',
    rejected: 'Rejected', late: 'Late submissions' }
  return <div className="event-metrics">{Object.entries(labels).map(([key, title]) =>
    <StatCard key={key} {...{ title }} value={data[key]} />)}</div>
}

export function ActivityDirectoryPage({ zone = false }) {
  const [params] = useSearchParams()
  const rawStatus = params.get('status')
  const state = (rawStatus === 'pending' || Object.hasOwn(activityStates, rawStatus)) ? rawStatus : zone ? 'pending' : ''
  const options = useData('activities/options/')
  return <ActivityDirectory key={`${zone}-${state}`} {...{ zone, state, options }} />
}

function ActivityDirectory({ zone, state, options }) {
  const { timezone } = useBranding()
  const [mode, setMode] = useState('cards')
  const [filters, setFilters] = useState({ page: 1, status: state })
  const [activityType, setActivityType] = useState('')
  const [eventId, setEventId] = useState('')
  const independent = activityType === 'independent'
  const { data, error, reload } = useData('activities/?' + new URLSearchParams(filters))
  const columns = [
    { key: 'title', label: 'Activity', rowHeader: true, render: (row) => <>
      <Button to={activityLink(row.id, zone)} tone="quiet">{row.title || 'Untitled activity'}</Button><small>{row.reference_code}</small>
    </> },
    ...(zone ? [{ key: 'organization', label: 'Organization', render: (row) => <>
      {row.organization.name} · {row.organization.kind}<small>{row.organization.parent_cluster_name}</small>
    </> }] : []),
    { key: 'classification', label: 'Classification', render: (row) => <>
      {row.category_name || 'Unclassified'}<small>{row.wing_name || 'General'}</small>
    </> },
    { key: 'event', label: 'Assigned event', render: (row) => row.event_title || '—' },
    { key: 'submitted_at', label: 'Submitted', render: (row) => row.submitted_at ? formatActivityTime(row.submitted_at, timezone) : '—' },
    { key: 'status', label: 'Status', render: (row) => <ActivityBadges activity={row} /> },
  ]
  return <section className="stack">
    <PageHeader title={zone ? 'Activity Review' : 'My Activities'}
      description={zone ? 'Review finalized reports and evidence from Cluster and Unit organizations.' : 'Event reports and independent activities for your organization.'}
      actions={!zone && <Button to="/my-activities/new" icon={Plus}>Report an independent activity</Button>} />
    {zone && <ZoneStats />}
    {options.error && <EventError error={options.error} retry={options.reload} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" label="Search activities" placeholder="Title, event or reference code" maxLength={150} />
      <Select name="activity_type" label="Activity type" value={activityType} onChange={(event) => {
        const next = event.target.value
        setActivityType(next)
        if (!zone && next === 'independent') setEventId('')
      }}><option value="">All types</option><OptionList entries={activityTypes} /></Select>
      {!zone && <ActivityChoice name="event" label="Assigned event" endpoint="activities/event-options/" paginated
        emptyLabel="All events" value={eventId} onChange={setEventId} disabled={independent}
        hint={independent ? 'Independent activities do not have an assigned event.' : undefined} />}
      <Select name="status" label="Status" defaultValue={state}><option value="">All statuses</option>
        <option value="pending">Pending review queue</option>
        <OptionList entries={zone ? Object.fromEntries(Object.entries(activityStates).filter(([key]) => key !== 'draft')) : activityStates} />
      </Select>
      {[...references, ...(zone ? zoneReferences : [])].map(([name, label, lookup]) => <ActivityChoice key={name}
        {...{ name, label, lookup }} options={options.data} extra={name === 'wing' ? <option value="general">General activity</option> : null} />)}
      {zone && <>
        <Select name="organization_type" label="Organization type"><option value="">Both types</option><option value="cluster">Cluster</option><option value="unit">Unit</option></Select>
        <Select name="late" label="Timeliness"><option value="">All submissions</option><option value="yes">Late</option><option value="no">On time</option></Select>
        <DateInput label="Submitted from" name="submitted_from" /><DateInput label="Submitted through" name="submitted_to" /></>}
      <Select name="sort" label="Sort by"><OptionList entries={{ '-updated_at': 'Recently updated', '-submitted_at': 'Latest submitted',
        submitted_at: 'Earliest submitted', '-start_date': 'Latest activity date', title: 'Title A–Z', '-title': 'Title Z–A' }} /></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    <ViewSwitch label="Activity view" value={mode} onChange={setMode}
      choices={[{ value: 'cards', label: 'Cards', icon: LayoutGrid }, { value: 'table', label: 'Table', icon: List }]} />
    {error && <EventError error={error} retry={() => filters.page === 1 ? reload() : setFilters((old) => ({ ...old, page: 1 }))} />}
    {!data && !error && <Skeleton label="Loading activities…" />}
    {data?.count === 0 && <EmptyState title="No matching activities" />}
    {data?.results.length > 0 && <>
      {mode === 'table' ? <Card className="directory"><DataTable label={zone ? 'Submitted activities' : 'My activities'} rows={data.results} {...{ columns }} /></Card>
        : <div className="event-cards">{data.results.map((row) => <EventCard key={row.id}
          title={row.title || 'Untitled activity'} description={row.summary} dateTime={row.start_date}
          dateLabel={row.start_date} status={<ActivityBadges activity={row} />}
          image={row.cover ? { src: row.cover.thumbnail || row.cover.url, alt: row.cover.caption || 'Activity cover' } : null}
          action={<div className="stack">
            <p className="muted">{[row.reference_code, row.organization?.name, row.event_title].filter(Boolean).join(' · ')}</p>
            <div className="actions"><Badge>{row.category_name || 'Unclassified'}</Badge><Badge>{row.wing_name || 'General'}</Badge>
              <Button to={activityLink(row.id, zone)} tone="secondary">Open activity</Button></div>
          </div>} />)}</div>}
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((old) => ({ ...old, page }))} />
    </>}
  </section>
}

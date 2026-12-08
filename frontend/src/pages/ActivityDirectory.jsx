import { Plus } from 'lucide-react'
import { useState } from 'react'
import { ActivityChoice } from '../components/ActivityChoice'
import { activityRoot, activityStates, activityTypes } from '../components/ActivityParts'
import { ActivityRecord } from '../components/activities/ActivityReport'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { EventError } from '../components/EventParts'
import { Button, DateRange, EmptyState, FilterBar, LinkTabs, OptionList, PageHeader, Pagination, Select, Skeleton } from '../components/ui'
import { useBranding } from '../lib/branding'
import { useListOrigin } from '../lib/navigation'
import { useData } from '../lib/useData'

const localViews = { all: 'All', draft: 'Drafts', correction_requested: 'Corrections', submitted: 'Submitted' }
const zoneViews = { pending: 'Needs review', resubmitted: 'Resubmitted', all: 'All submissions', approved: 'Approved' }
const sorts = { '-updated_at': 'Recently updated', '-submitted_at': 'Latest submitted',
  submitted_at: 'Oldest submitted', '-start_date': 'Latest activity date', title: 'Title A–Z', '-title': 'Title Z–A' }
const admin = { organization_type: '', cluster: '', unit: '', submitted_from: '', submitted_to: '', late: '' }

function FilterFields({ zone, filters, states }) {
  const options = useData('activities/options/')
  const [type, setType] = useState(filters.activity_type)
  const [eventId, setEventId] = useState(filters.event)
  const [kind, setKind] = useState(filters.organization_type || '')
  const independent = type === 'independent'
  return <>
    <Select name="status" label="Status" defaultValue={filters.status}><OptionList entries={states} /></Select>
    <Select name="activity_type" label="Activity type" value={type} onChange={(event) => {
      const value = event.target.value
      setType(value)
      if (value === 'independent') setEventId('')
    }}><option value="">All activities</option><OptionList entries={activityTypes} /></Select>
    {options.error && <EventError error={options.error} retry={options.reload} />}
    <ActivityChoice name="wing" label="Wing" lookup="wings" options={options.data} defaultValue={filters.wing}
      extra={<option value="general">General activity</option>} />
    <ActivityChoice name="reporting_year" label="Reporting year" lookup="years" options={options.data}
      defaultValue={filters.reporting_year} extra={<option value="unassigned">Unassigned</option>} />
    {zone ? <ActivityChoice name="event" label="Assigned event" lookup="events" options={options.data} value={eventId}
      onChange={setEventId} disabled={independent} /> :
      <ActivityChoice name="event" label="Assigned event" endpoint="activities/" queryParams={{ include: 'event_choices' }} paginated
        value={eventId} onChange={setEventId} disabled={independent} />}
    {zone && <>
      <Select label="Organization type" name="organization_type" value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="">Both types</option><option value="cluster">Cluster</option><option value="unit">Unit</option>
      </Select>
      {kind !== 'cluster' && <ActivityChoice name="unit" label="Unit" lookup="units" options={options.data} defaultValue={filters.unit} />}
      {kind !== 'unit' && <ActivityChoice name="cluster" label="Cluster or historical parent" lookup="clusters" options={options.data}
        defaultValue={filters.cluster} />}
      <DateRange label="Submission dates" from={{ name: 'submitted_from', defaultValue: filters.submitted_from }}
        through={{ name: 'submitted_to', defaultValue: filters.submitted_to }} />
      <Select label="Timeliness" name="late" defaultValue={filters.late}>
        <option value="">All submissions</option><option value="yes">Late</option><option value="no">On time</option>
      </Select>
    </>}
    <Select label="Sort by" name="sort" defaultValue={filters.sort}>
      <option value="">Default order</option><OptionList entries={sorts} />
    </Select>
    <Button type="submit" tone="secondary">Apply filters</Button>
  </>
}

export function ActivityDirectoryPage({ zone = false }) {
  return <ActivityDirectory key={zone ? 'zone' : 'local'} {...{ zone }} />
}

function ActivityDirectory({ zone }) {
  const { timezone } = useBranding()
  const origin = useListOrigin()
  const main = zone ? zoneViews : localViews
  const statuses = { all: 'All statuses', ...(zone && { pending: 'Needs review' }),
    ...Object.fromEntries(Object.entries(activityStates).filter(([key]) => !zone || key !== 'draft')) }
  const defaultStatus = zone ? 'pending' : 'all'
  const defaults = { search: '', status: defaultStatus, activity_type: '', event: '', wing: '', reporting_year: '', sort: '', page: 1,
    ...(zone && admin) }
  const { values, update, clear } = useDirectoryQuery(defaults)
  const current = Object.hasOwn(statuses, values.status) ? values.status : defaultStatus
  const filters = { ...values, status: current, ...(values.activity_type === 'independent' && { event: '' }) }
  const params = new URLSearchParams(Object.entries({ ...filters, status: current === 'all' ? '' : current,
    sort: filters.sort || (zone && ['pending', 'resubmitted'].includes(current) ? 'submitted_at' : '-updated_at'),
  }).filter(([, value]) => value !== ''))
  const { data, error, reload } = useData('activities/?' + params, { delay: filters.search.trim() ? 250 : 0 })
  const root = activityRoot(zone)
  function tabHref(status) {
    const tab = new URLSearchParams(Object.entries(filters).filter(([name, value]) => value && !['status', 'page'].includes(name)))
    tab.set('status', status)
    return root + '?' + tab
  }
  const chips = [
    ['status', 'Status', current !== defaultStatus && statuses[current]], ['activity_type', 'Type', activityTypes[filters.activity_type]],
    ['event', 'Event', filters.event && 'Selected'], ['wing', 'Wing', filters.wing && (filters.wing === 'general' ? 'General' : 'Selected')],
    ['reporting_year', 'Reporting year', filters.reporting_year && (filters.reporting_year === 'unassigned' ? 'Unassigned' : 'Selected')],
    ['organization_type', 'Organization type', { cluster: 'Cluster', unit: 'Unit' }[filters.organization_type]],
    ['cluster', 'Cluster', filters.cluster && 'Selected'], ['unit', 'Unit', filters.unit && 'Selected'],
    ['submitted_from', 'From', filters.submitted_from], ['submitted_to', 'Through', filters.submitted_to],
    ['late', 'Timeliness', { yes: 'Late', no: 'On time' }[filters.late]], ['sort', 'Sort', sorts[filters.sort]],
  ].filter(([, , value]) => value).map(([key, label, value]) => ({ key, label, value }))
  const hasFilters = filters.search || chips.length > 0
  const filterKey = JSON.stringify(Object.entries(filters).filter(([name]) => name !== 'search' && name !== 'page'))

  function apply(event) {
    event.preventDefault()
    const next = Object.fromEntries(new FormData(event.currentTarget))
    update({ ...defaults, search: filters.search, ...next })
  }

  return <section className="stack activity-workspace">
    <PageHeader title={zone ? 'Activity review' : 'My activities'} actions={zone ? filters.event && <Button
      to={`/events/${filters.event}?tab=performance`} tone="secondary">Event participation</Button> :
      <Button to="/my-activities/new" state={origin} icon={Plus}>New activity</Button>} />
    <LinkTabs label="Activity status views" current={current}
      items={Object.entries(main).map(([id, label]) => ({ id, label, to: tabHref(id) }))} />
    <DirectorySearch label="Search activities" placeholder={zone ? 'Activity, event or organization' : 'Activity title or event'}
      value={filters.search} onSearch={(search) => update({ search, page: 1 })} />
    <FilterBar label="Activity filters" mobileSheet collapsible activeFilters={chips} onClear={clear} onSubmit={apply}>
      <FilterFields key={filterKey} {...{ zone, filters, states: statuses }} />
    </FilterBar>
    {error && <EventError error={error} retry={() => values.page === 1 ? reload() : update({ page: 1 })} />}
    {!data && !error && <Skeleton label={zone ? 'Loading review queue…' : 'Loading your activities…'} />}
    {data?.count === 0 && <EmptyState title={hasFilters ? 'No matching activities' : zone ? 'No activities awaiting review' : 'No activities yet'}
      action={hasFilters ? <Button tone="outline" onClick={clear}>Clear filters</Button> :
        !zone && <Button to="/my-activities/new">New activity</Button>} />}
    {data?.results.length > 0 && <>
      <div className="activity-record-grid">{data.results.map((activity) => <ActivityRecord key={activity.id} {...{ activity, timezone, zone, origin }} />)}</div>
      <Pagination {...data} page={values.page} onChange={(page) => update({ page })} />
    </>}
  </section>
}

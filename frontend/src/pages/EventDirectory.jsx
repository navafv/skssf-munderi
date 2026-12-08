import { CalendarDays, Plus } from 'lucide-react'
import { ActivityChoice } from '../components/ActivityChoice'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { EventError } from '../components/EventParts'
import { EventRecord } from '../components/events/EventRecord'
import { Button, EmptyState, FilterBar, LinkTabs, OptionList, PageHeader, Pagination, Select, Skeleton, TextLink } from '../components/ui'
import { assignedViews, deadlineStates, eventRoot, eventStates, targetTypes } from '../lib/events'
import { useListOrigin } from '../lib/navigation'
import { useData } from '../lib/useData'

const zoneViews = { all: 'All events', upcoming: 'Upcoming', ongoing: 'Ongoing' }
const primaryAssigned = { all: 'All assigned', pending_submission: 'Reports due', approaching: 'Deadlines', upcoming: 'Upcoming' }
const sorts = { '-start_at': 'Latest event start', start_at: 'Earliest event start', deadline_at: 'Earliest deadline',
  '-deadline_at': 'Latest deadline', title: 'Title A–Z', '-updated_at': 'Recently edited' }

function EventFilters({ assigned, values, update, clear }) {
  const lifecycle = assigned ? { published: 'Published', closed: 'Closed', cancelled: 'Cancelled' } : eventStates
  const filters = [
    ['status', 'Status', lifecycle], ['wing', 'Wing', { general: 'General activity' }],
    ['reporting_year', 'Reporting year', { unassigned: 'Unassigned' }], ['deadline_status', 'Submissions', deadlineStates],
    ['target_type', 'Recipients', targetTypes], ['sort', 'Order', sorts],
  ]
  const activeFilters = filters.filter(([key]) => values[key]).map(([key, label, options]) => ({
    key, label, value: options[values[key]] || 'Selected',
  }))
  return <FilterBar label="Event filters" mobileSheet collapsible {...{ activeFilters }} onClear={clear} onSubmit={(event) => {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    update({ ...fields, ...(fields.status && fields.status !== 'published' ? { view: '' } : {}), page: 1 })
  }}>
      <Select name="status" label="Status" defaultValue={values.status}><option value="">All statuses</option><OptionList entries={lifecycle} /></Select>
      <ActivityChoice name="wing" label="Wing" endpoint="wings/" queryParams={{ choice: '1', usage: 'events' }} paginated
        extra={<option value="general">General activity</option>} defaultValue={values.wing} />
      <ActivityChoice name="reporting_year" label="Reporting year" endpoint="reporting-years/" queryParams={{ choice: '1', usage: 'events' }}
        paginated defaultValue={values.reporting_year} extra={<option value="unassigned">Unassigned</option>} />
      {!assigned && <Select name="target_type" label="Recipients" defaultValue={values.target_type}><option value="">All recipients</option><OptionList entries={targetTypes} /></Select>}
      <Select name="deadline_status" label="Submission window" defaultValue={values.deadline_status}><option value="">Any time</option><OptionList entries={deadlineStates} /></Select>
      <Select name="sort" label="Sort by" defaultValue={values.sort}><option value="">Default order</option><OptionList entries={sorts} /></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
  </FilterBar>
}

export function EventDirectoryPage({ assigned = false }) {
  return <EventDirectory key={String(assigned)} {...{ assigned }} />
}

function EventDirectory({ assigned }) {
  const { values, update, clear } = useDirectoryQuery({
    search: '', view: '', status: '', wing: '', reporting_year: '', deadline_status: '', ...(!assigned && { target_type: '' }), sort: '', page: 1,
  })
  const origin = useListOrigin()
  const root = eventRoot(assigned)
  const views = assigned ? assignedViews : zoneViews
  const primary = assigned ? primaryAssigned : zoneViews
  const view = Object.hasOwn(views, values.view) ? values.view : 'all'
  const defaultSort = ['approaching', 'pending_submission', 'accepting'].includes(view) ? 'deadline_at'
    : view === 'upcoming' ? 'start_at' : '-start_at'
  const args = { ...values, view: view === 'all' ? '' : view, sort: values.sort || defaultSort }
  const query = new URLSearchParams(Object.entries(args).filter(([, value]) => value !== ''))
  const { data, error, reload } = useData('events/?' + query, { delay: values.search.trim() ? 250 : 0 })
  const filtered = view !== 'all' || Object.entries(values).some(([key, value]) => !['view', 'page', 'sort'].includes(key) && value)
  const tab = assigned ? view : values.status === 'draft' ? 'draft' : view
  const switchView = (id) => {
    const params = new URLSearchParams(Object.entries(values).filter(([key, value]) => !['view', 'status', 'page', 'sort'].includes(key) && value))
    if (id === 'draft') params.set('status', id)
    else if (id !== 'all') params.set('view', id)
    return root + (params.size ? '?' + params : '')
  }
  const filterKey = JSON.stringify(Object.entries(values).filter(([key]) => !['search', 'page'].includes(key)))
  const featured = assigned ? primary : { all: primary.all, draft: 'Drafts', upcoming: primary.upcoming, ongoing: primary.ongoing }
  const more = Object.fromEntries(Object.entries(views).filter(([value]) => !Object.hasOwn(primary, value)))

  return <section className="stack event-workspace">
    <PageHeader title={assigned ? 'Assigned events' : 'Events'} actions={<>
      <Button to={root + '/calendar'} state={origin} tone="secondary" icon={CalendarDays}>Calendar</Button>
      {!assigned && <Button to="/events/new" state={origin} icon={Plus}>New event</Button>}
    </>} />
    <LinkTabs label="Event views" current={tab} items={Object.entries(featured).map(([id, label]) => ({ id, label, to: switchView(id) }))} />
    <DirectorySearch label="Search events" placeholder="Event title or description" value={values.search} onSearch={(search) => update({ search, page: 1 })} />
    <div className={assigned ? "event-directory-tools event-directory-tools--assigned" : "event-directory-tools"}>
      <EventFilters key={filterKey}
        {...{ assigned, values, update }} clear={() => update({ status: '', wing: '', reporting_year: '', deadline_status: '', target_type: '', sort: '', page: 1 })} />
      {assigned && <Select label="More event views" value={Object.hasOwn(more, view) ? view : ''} onChange={(event) =>
        update({ view: event.target.value, status: '', sort: '', page: 1 })}>
        <option value="">Choose a view</option><OptionList entries={more} />
      </Select>}
    </div>
    {assigned && <p className="event-report-links"><TextLink to="/my-activities?status=draft&activity_type=assigned">Report drafts</TextLink>
      <TextLink to="/my-activities?status=correction_requested&activity_type=assigned">Corrections</TextLink></p>}
    {error && <EventError error={error} retry={() => values.page === 1 ? reload() : update({ page: 1 })} />}
    {!data && !error && <Skeleton label="Loading events…" />}
    {data?.count === 0 && <EmptyState title={filtered ? view === 'upcoming' ? 'No upcoming events' : 'No matching events'
      : assigned ? 'No assigned events yet' : 'No events yet'}
      action={filtered ? <Button tone="secondary" onClick={clear}>Show all events</Button>
        : !assigned && <Button to="/events/new">New event</Button>} />}
    {data?.results.length > 0 && <>
      <div className="event-record-list">{data.results.map((event) => <EventRecord key={event.id} {...{ event, assigned, origin }} />)}</div>
      <Pagination {...data} page={values.page} onChange={(page) => update({ page })} />
    </>}
  </section>
}

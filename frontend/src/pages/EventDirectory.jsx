import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, List, Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { OptionList } from './ActivityConfigPage'
import { EventSubmissionAction } from "../components/ActivityParts"
import { Deadline, EventError, EventStatus } from '../components/EventParts'
import { EventCard } from '../components/presentation'
import { Badge, Button, Card, DataTable, EmptyState, FilterBar, Input, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton, StatCard } from '../components/ui'
import { formatActivityTime, useBranding } from '../lib/branding'
import { assignedViews, deadlineStates, eventLink, eventRoot, eventStates, localDate, targetTypes } from '../lib/events'
import { useData } from '../lib/useData'

function EventStats() {
  const { data, error, reload } = useData('events/dashboard/')
  if (error) return <EventError error={error} retry={reload} />
  if (!data) return <Skeleton label="Loading event statistics…" />
  const labels = { total: 'Total events', ...eventStates, scheduled: 'Scheduled visibility', due_soon: 'Deadlines within 7 days' }
  return <>
    <div className="event-metrics">{Object.entries(labels).map(([key, title]) =>
      <StatCard key={key} title={title} value={data.counts[key]} />)}</div>
    {data.next_deadlines.length > 0 && <Card className="stack">
      <SectionHeader title="Next deadlines" />
      <ul className="event-deadline-list">{data.next_deadlines.map((event) => <li key={event.id}>
        <Button to={eventLink(event.id)} tone="quiet">{event.title}</Button><Deadline event={event} />
      </li>)}</ul>
    </Card>}
  </>
}

export function EventDirectoryCard({ event, assigned = false }) {
  return <EventCard title={event.title} description={event.summary} dateTime={event.start_at}
    dateLabel={formatActivityTime(event.start_at, event.timezone)} status={<EventStatus {...{ event }} />}
    image={event.cover ? { src: event.cover.thumbnail || event.cover.url, alt: event.cover.caption || `${event.title} cover` } : null}
    action={<div className="stack">
      <div className="actions"><Badge>{event.category_name}</Badge>{(event.wing_name || assigned) && <Badge>{event.wing_name || 'General'}</Badge>}
        {event.maximum_points != null && <Badge>Max {event.maximum_points} points</Badge>}</div>
      {assigned && event.end_at !== event.start_at && <p className="muted">Ends {formatActivityTime(event.end_at, event.timezone)}</p>}
      <Deadline {...{ event, assigned }} />
      {assigned && <EventSubmissionAction {...{ event }} />}
      <div><Button to={eventLink(event.id, '', assigned)} tone="secondary">Open event</Button></div>
    </div>} />
}

export function EventDirectoryPage({ assigned = false }) {
  const [params] = useSearchParams()
  const requested = params.get('view')
  const view = assigned && Object.hasOwn(assignedViews, requested) ? requested : 'all'
  const options = useData(assigned ? 'events/assigned/options/' : 'events/options/')
  return <EventDirectory key={`${assigned}-${view}`} {...{ assigned, options, view }} />
}

function ReferenceFilter({ name, label, items, extra, lookup, canSearch }) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const query = canSearch && search.trim()
    ? 'events/assigned/options/?' + new URLSearchParams({ filter: lookup, search }) : null
  const result = useData(query)
  const visible = query ? result.data?.[lookup] ?? [] : items ?? []
  return <div className="stack compact-stack">
    {canSearch && <SearchField label={`Find ${label.toLowerCase()}`} maxLength={150} value={search}
      onChange={(event) => setSearch(event.target.value)} />}
    <Select {...{ name, label }} value={selected?.id ?? ''} onChange={(event) => {
      const value = event.target.value
      setSelected(value ? { id: value, name: event.target.selectedOptions[0].textContent } : null)
    }}>
      <option value="">All</option>{extra}
      {selected && selected.id !== 'general' && !visible.some((item) => String(item.id) === selected.id)
        && <option value={selected.id}>{selected.name}</option>}
      {visible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Select>
    {query && !result.data && !result.error && <small role="status">Searching choices…</small>}
    {result.error && <Button tone="quiet" onClick={result.reload}>Retry choice search</Button>}
    {(query ? result.data?.more?.[lookup] : canSearch) && <small className="muted">Search to find additional choices.</small>}
  </div>
}

function EventDirectory({ assigned, options, view }) {
  const [mode, setMode] = useState('cards')
  const [filters, setFilters] = useState({ page: 1 })
  const { data, error, reload } = useData('events/?' + new URLSearchParams({
    ...filters, ...(view === 'all' ? {} : { view }),
  }))
  const root = eventRoot(assigned)
  const link = (id) => eventLink(id, '', assigned)
  const references = [
    ['wing', 'Wing', 'wings', <option key="general" value="general">General activity</option>],
    ['category', 'Category', 'categories'],
    ['term', 'Committee term', 'terms'],
    ['reporting_period', 'Reporting period', 'periods'],
  ]
  const columns = [
    { key: 'title', label: 'Event', rowHeader: true, render: (row) => <>
      <Button to={link(row.id)} tone="quiet">
        {assigned && row.cover && <img className="assigned-event-thumbnail" src={row.cover.thumbnail || row.cover.url} alt="" loading="lazy" />}
        {row.title}
      </Button>
      <small>{row.reference_code}{assigned && row.summary ? ` · ${row.summary}` : ''}</small>
    </> },
    { key: 'category_name', label: 'Category' },
    { key: 'wing_name', label: 'Wing', render: (row) => row.wing_name || 'General' },
    { key: 'start_at', label: assigned ? 'Event dates' : 'Starts', render: (row) => <>
      {formatActivityTime(row.start_at, row.timezone)}
      {assigned && row.end_at !== row.start_at && <small>Ends {formatActivityTime(row.end_at, row.timezone)}</small>}
    </> },
    { key: 'deadline_at', label: 'Deadline', render: (row) => <Deadline event={row} {...{ assigned }} /> },
    { key: 'maximum_points', label: 'Max points', render: (row) => row.maximum_points ?? '—' },
    { key: 'status', label: 'Status', render: (row) => <><EventStatus event={row} />{assigned && <EventSubmissionAction event={row} compact />}</> },
  ]
  return <section className="stack">
    <PageHeader title={assigned ? 'Assigned Events' : 'Events'}
      description={assigned ? undefined : 'Plan and publish Zone events, deadlines, and recipient assignments.'} actions={<>
      <Button to={`${root}/calendar`} tone="secondary" icon={CalendarDays}>Calendar</Button>
      {!assigned && <Button to="/events/new" icon={Plus}>Create event</Button>}
    </>} />
    {assigned ? <nav className="actions" aria-label="Assigned event views">
      {Object.entries(assignedViews).map(([value, label]) => <Button key={value}
        to={value === 'all' ? root : `${root}?view=${value}`}
        tone={value === view ? 'primary' : 'secondary'} aria-current={value === view ? 'page' : undefined}>{label}</Button>)}
    </nav> : <EventStats />}
    {options.error && <EventError error={options.error} retry={options.reload} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" label="Search events" placeholder="Title or reference code" maxLength={150} />
      {references.map(([name, label, lookup, extra]) => <ReferenceFilter key={name}
        {...{ name, label, lookup, extra }} items={options.data?.[lookup]} canSearch={assigned && options.data?.more?.[lookup]} />)}
      {!assigned && <Select name="target_type" label="Target type"><option value="">All targets</option><OptionList entries={targetTypes} /></Select>}
      <Select name="status" label="Lifecycle"><option value="">All states</option><OptionList entries={assigned
        ? { published: 'Published', closed: 'Closed', cancelled: 'Cancelled' } : eventStates} /></Select>
      <Select name="deadline_status" label="Deadline status"><option value="">All deadlines</option><OptionList entries={deadlineStates} /></Select>
      <Select name="sort" label="Sort by"><OptionList entries={{
        '-start_at': 'Latest event start', start_at: 'Earliest event start', deadline_at: 'Earliest deadline',
        '-deadline_at': 'Latest deadline', title: 'Title A–Z', '-updated_at': 'Recently edited',
      }} /></Select>
      <Button type="submit" tone="secondary">Apply filters</Button>
    </FilterBar>
    <div className="actions" aria-label="Event view">
      <Button icon={LayoutGrid} tone={mode === 'cards' ? 'primary' : 'secondary'} aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}>Cards</Button>
      <Button icon={List} tone={mode === 'table' ? 'primary' : 'secondary'} aria-pressed={mode === 'table'} onClick={() => setMode('table')}>Table</Button>
    </div>
    {error && <EventError error={error} retry={() => filters.page === 1 ? reload() : setFilters((previous) => ({ ...previous, page: 1 }))} />}
    {!data && !error && <Skeleton label="Loading events…" />}
    {data?.count === 0 && <EmptyState title={assigned ? 'No matching assigned events' : 'No matching events'}
      description={assigned ? 'Try another event view or change the filters.' : 'Change a filter or create an event.'} />}
    {data?.results.length > 0 && <>
      {mode === 'table' ? <Card className="directory"><DataTable label={assigned ? 'Assigned events' : 'Events'} rows={data.results} {...{ columns }} /></Card>
        : <div className="event-cards">{data.results.map((row) =>
          <EventDirectoryCard key={row.id} event={row} {...{ assigned }} />)}</div>}
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    </>}
  </section>
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const monthPattern = /^(19[0-9]{2}|[2-9][0-9]{3})-(0[1-9]|1[0-2])$/u
const markerLabels = { event: 'Event date', opens: 'Submissions open', due: 'Submission deadline' }

function calendarMarkers(events, day, timezone) {
  const markers = []
  for (const { event, starts, ends, opens, deadline } of events) {
    if (starts <= day && ends >= day) {
      const times = [
        starts === day ? formatActivityTime(event.start_at, timezone) : null,
        ends === day && event.start_at !== event.end_at ? formatActivityTime(event.end_at, timezone) : null,
      ].filter(Boolean)
      markers.push({ event, kind: 'event', date: starts === day ? event.start_at : ends === day ? event.end_at : null, time: times.join(' → ') })
    }
    if (opens === day) markers.push({ event, kind: 'opens', date: event.submission_opens_at, time: formatActivityTime(event.submission_opens_at, timezone) })
    if (deadline === day) markers.push({ event, kind: 'due', date: event.deadline_at, time: formatActivityTime(event.deadline_at, timezone) })
  }
  return markers.sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0))
}

export function EventCalendarPage({ assigned = false }) {
  const { timezone } = useBranding()
  const [params, setParams] = useSearchParams()
  const requestedMonth = params.get('month') || ''
  const month = monthPattern.test(requestedMonth) && requestedMonth <= '9998-12' ? requestedMonth : ''
  const category = params.get('category') || 'events'
  const layout = params.get('layout') === 'agenda' ? 'agenda' : 'month'
  const requestedPage = Number(params.get('page'))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const { data, error, reload } = useData('events/calendar/?' + new URLSearchParams({ page, category, ...(month ? { month } : {}) }))
  const root = eventRoot(assigned)
  const displayed = data?.month || month || localDate(Date.now(), timezone).slice(0, 7)
  const [year, number] = displayed.split('-').map(Number)
  const first = new Date(Date.UTC(year, number - 1, 1))
  const dayCount = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const monthTitle = new Intl.DateTimeFormat('en-IN', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(first)
  const matchingEvents = (category === "events" ? data?.results : null)?.map((event) => ({
    event, starts: localDate(event.start_at, data.timezone), ends: localDate(event.end_at, data.timezone),
    opens: localDate(event.submission_opens_at, data.timezone), deadline: localDate(event.deadline_at, data.timezone),
  })) ?? []
  const days = Array.from({ length: dayCount }, (_, index) => {
    const number = index + 1
    const date = `${displayed}-${String(number).padStart(2, '0')}`
    const markers = category === 'events' ? calendarMarkers(matchingEvents, date, data?.timezone)
      : (data?.results ?? []).filter((item) => item.day === date).map((item) => ({ item }))
    return { number, date, markers }
  })

  function update(next) {
    setParams({ ...(month ? { month } : {}), layout, category, page: '1', ...next })
  }

  function shift(offset) {
    const date = new Date(Date.UTC(year, number - 1 + offset, 1))
    const value = date.toISOString().slice(0, 7)
    if (monthPattern.test(value) && value <= '9998-12') update({ month: value })
  }

  const navigation = `?calendar=${displayed}&layout=${layout}`
  function dayEntries(day, agenda) {
    return day.markers.map(({ event, kind, date, time, item }) => {
      if (item) return <Button key={item.id} tone="quiet" className="calendar-entry" to={item.url}>
        <Badge tone={category === 'corrections' ? 'warning' : 'info'}>{item.label}</Badge><span>{item.title}</span>
      </Button>
      const content = <>
        <Badge tone={kind === 'due' ? 'warning' : kind === 'opens' ? 'info' : 'neutral'}>{markerLabels[kind]}</Badge>
        <span>{event.title}{event.status === 'closed' && <small> · Closed</small>}</span>
        {assigned && kind === "due" && <EventSubmissionAction event={event} compact />}
        {agenda && time && <time className="muted" dateTime={date || undefined}>{time}</time>}
      </>
      return <Button key={`${event.id}-${kind}`} tone="quiet" className="calendar-entry"
        to={eventLink(event.id, '', assigned) + (assigned ? navigation : '')}>{content}</Button>
    })
  }

  return <section className="stack">
    <PageHeader title="Event Calendar" description={assigned ? 'Assigned event dates, submission openings and deadlines.' :
      'Published events and submission deadlines in the Zone timezone.'}
      actions={<Button to={root} tone="secondary" icon={ArrowLeft}>{assigned ? 'Assigned Events' : 'Events'}</Button>} />
    <Card className="stack">
      <div className="actions">
        <Button tone="secondary" icon={ChevronLeft} onClick={() => shift(-1)} disabled={displayed === '1900-01'}>Previous month</Button>
        <Input label="Calendar month" type="month" min="1900-01" max="9998-12" value={displayed} onChange={(event) => {
          if (monthPattern.test(event.target.value) && event.target.value <= '9998-12') update({ month: event.target.value })
        }} />
        <Button tone="secondary" icon={ChevronRight} onClick={() => shift(1)} disabled={displayed === '9998-12'}>Next month</Button>
      </div>
      <SectionHeader title={monthTitle} description={data?.timezone} />
      <Select label="Calendar category" value={category} onChange={(event) => update({ category: event.target.value })}>
        <option value="events">Assigned event dates</option><option value="corrections">Correction deadlines</option>
        <option value="terms">Committee terms</option><option value="periods">Reporting periods</option>
        <option value="announcements">Announcements</option>
      </Select>
      <div className="actions" aria-label="Calendar layout">
        <Button tone={layout === 'month' ? 'primary' : 'secondary'} aria-pressed={layout === 'month'} onClick={() => update({ layout: 'month', page })}>Month</Button>
        <Button tone={layout === 'agenda' ? 'primary' : 'secondary'} aria-pressed={layout === 'agenda'} onClick={() => update({ layout: 'agenda', page })}>Agenda</Button>
      </div>
      {error && <EventError error={error} retry={() => page === 1 ? reload() : update({})} />}
      {!data && !error && <Skeleton label="Loading calendar…" />}
      {data?.count === 0 && <EmptyState title="No entries in this category this month" />}
      {data?.count > 0 && <>
        {layout === 'month' ? <div className="event-calendar">
          {weekdays.map((day) => <span className="event-weekday muted" key={day}>{day}</span>)}
          {Array.from({ length: first.getUTCDay() }, (_, index) => <span aria-hidden="true" key={`blank-${index}`} className="event-calendar-blank" />)}
          {days.map((day) => <section key={day.date} className={`event-calendar-day${day.markers.length ? '' : ' event-calendar-empty'}`}>
            <time dateTime={day.date} aria-label={`${day.number} ${monthTitle}`}>{day.number}</time>
            {dayEntries(day, false)}
          </section>)}
        </div> : <div className="stack">
          {days.filter((day) => day.markers.length).map((day) => <section className="event-agenda-day stack" key={day.date}>
            <h3><time dateTime={day.date}>{day.number} {monthTitle}</time></h3>
            <div className="stack">{dayEntries(day, true)}</div>
          </section>)}
        </div>}
        <Pagination {...data} {...{ page }} onChange={(value) => update({ page: value })} />
      </>}
    </Card>
  </section>
}

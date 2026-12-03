import { ArrowLeft, CalendarDays, LayoutGrid, List, Plus } from 'lucide-react'
import { useState } from 'react'
import { OptionList } from './ActivityConfigPage'
import { Deadline, EventError, EventStatus } from '../components/EventParts'
import { EventCard } from '../components/presentation'
import { Badge, Button, Card, DataTable, EmptyState, FilterBar, Input, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton, StatCard } from '../components/ui'
import { formatActivityTime, useBranding } from '../lib/branding'
import { deadlineStates, eventLink, eventStates, localDate, targetTypes } from '../lib/events'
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

export function EventDirectoryPage() {
  const [mode, setMode] = useState('cards')
  const [filters, setFilters] = useState({ page: 1 })
  const options = useData('events/options/')
  const { data, error, reload } = useData('events/?' + new URLSearchParams(filters))
  const references = [
    ['wing', 'Wing', options.data?.wings, <option key="general" value="general">General activity</option>],
    ['category', 'Category', options.data?.categories],
    ['term', 'Committee term', options.data?.terms],
    ['reporting_period', 'Reporting period', options.data?.periods],
  ]
  const columns = [
    { key: 'title', label: 'Event', rowHeader: true, render: (row) => <><Button to={eventLink(row.id)} tone="quiet">{row.title}</Button><small>{row.reference_code}</small></> },
    { key: 'category_name', label: 'Category' },
    { key: 'wing_name', label: 'Wing', render: (row) => row.wing_name || 'General' },
    { key: 'start_at', label: 'Starts', render: (row) => formatActivityTime(row.start_at, row.timezone) },
    { key: 'deadline_at', label: 'Deadline', render: (row) => <Deadline event={row} /> },
    { key: 'maximum_points', label: 'Max points', render: (row) => row.maximum_points ?? '—' },
    { key: 'status', label: 'Status', render: (row) => <EventStatus event={row} /> },
  ]
  return <section className="stack">
    <PageHeader title="Events" description="Plan and publish Zone events, deadlines, and recipient assignments." actions={<>
      <Button to="/events/calendar" tone="secondary" icon={CalendarDays}>Calendar</Button><Button to="/events/new" icon={Plus}>Create event</Button>
    </>} />
    <EventStats />
    {options.error && <EventError error={options.error} retry={options.reload} />}
    <FilterBar onSubmit={(event) => {
      event.preventDefault()
      setFilters({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField name="search" label="Search events" placeholder="Title or reference code" maxLength={150} />
      {references.map(([name, label, items, extra]) => <Select key={name} {...{ name, label }}>
        <option value="">All</option>{extra}{items?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>)}
      <Select name="target_type" label="Target type"><option value="">All targets</option><OptionList entries={targetTypes} /></Select>
      <Select name="status" label="Lifecycle"><option value="">All states</option><OptionList entries={eventStates} /></Select>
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
    {data?.count === 0 && <EmptyState title="No matching events" description="Change a filter or create an event." />}
    {data?.results.length > 0 && <>
      {mode === 'table' ? <Card className="directory"><DataTable label="Events" rows={data.results} {...{ columns }} /></Card>
        : <div className="event-cards">{data.results.map((row) => <EventCard key={row.id} title={row.title}
          description={row.summary} dateTime={row.start_at} dateLabel={formatActivityTime(row.start_at, row.timezone)}
          status={<EventStatus event={row} />}
          image={row.cover ? { src: row.cover.thumbnail, alt: row.cover.caption || `${row.title} cover` } : null}
          action={<div className="stack">
            <div className="actions"><Badge>{row.category_name}</Badge>{row.wing_name && <Badge>{row.wing_name}</Badge>}
              {row.maximum_points != null && <Badge>Max {row.maximum_points} points</Badge>}</div>
            <Deadline event={row} /><div><Button to={eventLink(row.id)} tone="secondary">Open event</Button></div>
          </div>} />)}</div>}
      <Pagination {...data} page={filters.page} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    </>}
  </section>
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function EventCalendarPage() {
  const { timezone } = useBranding()
  const [month, setMonth] = useState(() => localDate(Date.now(), timezone).slice(0, 7))
  const [page, setPage] = useState(1)
  const { data, error, reload } = useData('events/calendar/?' + new URLSearchParams({ month, page }))
  const [year, number] = month.split('-').map(Number)
  const first = new Date(Date.UTC(year, number - 1, 1))
  const dayCount = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const monthTitle = new Intl.DateTimeFormat('en-IN', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(first)
  const matchingEvents = data?.results.map((event) => ({
    event, starts: localDate(event.start_at, data.timezone), ends: localDate(event.end_at, data.timezone),
    deadline: localDate(event.deadline_at, data.timezone),
  })) ?? []
  return <section className="stack">
    <PageHeader title="Event calendar" description="Published events and submission deadlines in the Zone timezone."
      actions={<Button to="/events" tone="secondary" icon={ArrowLeft}>Events</Button>} />
    <Card className="stack">
      <Input label="Calendar month" type="month" min="1900-01" max="9998-12" value={month} onChange={(event) => {
        const value = event.target.value
        if (/^(19[0-9]{2}|[2-9][0-9]{3})-(0[1-9]|1[0-2])$/u.test(value)) { setMonth(value); setPage(1) }
      }} />
      <SectionHeader title={monthTitle} description={data ? `${data.timezone} · Showing page ${page} of event and deadline entries` : undefined} />
      {error && <EventError error={error} retry={() => page === 1 ? reload() : setPage(1)} />}
      {!data && !error && <Skeleton label="Loading calendar…" />}
      {data?.count === 0 && <EmptyState title="No events or deadlines this month" />}
      {data?.count > 0 && <>
        <div className="event-calendar">
          {weekdays.map((day) => <span className="event-weekday muted" key={day}>{day}</span>)}
          {Array.from({ length: first.getUTCDay() }, (_, index) => <span key={`blank-${index}`} className="event-calendar-blank" />)}
          {Array.from({ length: dayCount }, (_, index) => {
            const day = index + 1
            const key = `${month}-${String(day).padStart(2, '0')}`
            const entries = matchingEvents.filter((item) => (item.starts <= key && item.ends >= key) || item.deadline === key)
            return <section key={key} className={`event-calendar-day${entries.length ? '' : ' event-calendar-empty'}`}>
              <time dateTime={key}>{day}</time>
              {entries.map(({ event, deadline }) => <Button key={event.id} tone={deadline === key ? 'secondary' : 'quiet'}
                to={eventLink(event.id)}>{deadline === key ? 'Due · ' : ''}{event.title}</Button>)}
            </section>
          })}
        </div>
        <Pagination {...data} {...{ page }} onChange={setPage} />
      </>}
    </Card>
  </section>
}

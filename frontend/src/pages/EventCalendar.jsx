import { CalendarDays, ChevronLeft, ChevronRight, List } from 'lucide-react'
import { useRef } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { EventError } from '../components/EventParts'
import { DeadlineTime } from '../components/events/EventRecord'
import { Badge, BackLink, Button, Card, EmptyState, IconButton, Input, OptionList, PageHeader, Pagination, SectionHeader, Select, Skeleton, TextLink, ViewSwitch } from '../components/ui'
import { formatPortalDate, useBranding } from '../lib/branding'
import { calendarMonth, eventLink, eventRoot, localDate } from '../lib/events'
import { carriedListOrigin, useListOrigin } from '../lib/navigation'
import { useData } from '../lib/useData'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const calendars = { events: 'Events and deadlines', corrections: 'Correction deadlines', announcements: 'Announcements' }
const labels = { event: 'Event', opens: 'Submissions open', due: 'Submission deadline' }
const layouts = [{ value: 'month', label: 'Month', icon: CalendarDays }, { value: 'agenda', label: 'Agenda', icon: List }]
const asDate = (value) => new Date(value + 'T00:00:00Z')
const longDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' })
const dateLabel = (day) => longDate.format(asDate(day))
const validMonth = (value) => calendarMonth.test(value) && value <= '9998-12'

function monthDays(month) {
  const [year, number] = month.split('-').map(Number)
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`)
}

function agendaByDate(data, days, category, eventURL) {
  const index = new Map(days.map((day) => [day, []]))
  if (!data) return index
  if (category !== 'events') {
    for (const entry of data.results) index.get(entry.day)?.push({
      ...entry, href: entry.url, kind: category === 'corrections' ? 'due' : 'announcement',
    })
    return index
  }
  const timezone = data.timezone
  for (const event of data.results) {
    const first = localDate(event.start_at, timezone)
    const last = localDate(event.end_at, timezone)
    const opening = localDate(event.submission_opens_at, timezone)
    const deadline = localDate(event.deadline_at, timezone)
    const add = (day, kind, instant) => index.get(day)?.push({
      id: `${event.id}-${kind}`, kind, label: labels[kind], title: event.title, href: eventURL(event.id, day),
      instant, state: event.scheduled ? 'Scheduled publication' : event.status === 'closed' ? 'Closed' : null,
    })
    for (const day of days) {
      if (day >= first && day <= last) add(day, 'event', day === first ? event.start_at : day === last ? event.end_at : null)
    }
    add(opening, 'opens', event.submission_opens_at)
    add(deadline, 'due', event.deadline_at)
  }
  for (const entries of index.values()) entries.sort((a, b) =>
    (Date.parse(a.instant) || 0) - (Date.parse(b.instant) || 0) || a.title.localeCompare(b.title))
  return index
}

function CalendarToolbar({ month, onMonth, today, category, layout, update }) {
  const [year, number] = month.split('-').map(Number)
  const title = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(asDate(month + '-01'))
  function shift(offset) {
    const requested = new Date(Date.UTC(year, number + offset - 1, 1)).toISOString().slice(0, 7)
    if (validMonth(requested)) onMonth(requested)
  }
  return <div className="calendar-toolbar stack compact-stack">
    <div className="calendar-toolbar-month">
      <h2 aria-live="polite">{title}</h2>
      <div className="actions">
        <IconButton label="Previous month" icon={ChevronLeft} onClick={() => shift(-1)} disabled={month === '1900-01'} />
        <Button tone="outline" onClick={() => onMonth(today.slice(0, 7), today)}>Today</Button>
        <IconButton label="Next month" icon={ChevronRight} onClick={() => shift(1)} disabled={month === '9998-12'} />
      </div>
    </div>
    <div className="calendar-controls">
      <Input label="Jump to month" type="month" min="1900-01" max="9998-12" value={month}
        onChange={(event) => { if (validMonth(event.target.value)) onMonth(event.target.value) }} />
      <Select label="Show" value={category} onChange={(event) => update({ category: event.target.value, page: 1 })}><OptionList entries={calendars} /></Select>
      <ViewSwitch label="Calendar layout" value={layout} onChange={(value) => update({ layout: value })} choices={layouts} />
    </div>
  </div>
}

function MonthCalendar({ days, index, selected, today, chooseDay }) {
  const dayButtons = useRef(new Map())
  function moveFocus(event, day) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (!Object.hasOwn(offsets, event.key) && !['Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const position = days.indexOf(day)
    const target = event.key === 'Home' ? days[0] : event.key === 'End' ? days.at(-1)
      : days[Math.max(0, Math.min(days.length - 1, position + offsets[event.key]))]
    chooseDay(target)
    dayButtons.current.get(target)?.focus()
  }
  const blanks = asDate(days[0]).getUTCDay()
  return <div className="month-calendar" role="group" aria-label="Select a calendar date">
    {weekdays.map((day) => <div className="calendar-weekday" key={day} aria-hidden="true">{day}</div>)}
    {Array.from({ length: blanks }, (_, i) => <span aria-hidden="true" key={i} className="calendar-blank" />)}
    {days.map((day) => {
      const entries = index.get(day)
      const deadlines = entries.filter(({ kind }) => kind === 'due').length
      return <button className="calendar-day-button" key={day} type="button" aria-pressed={day === selected}
        aria-current={day === today ? 'date' : undefined} tabIndex={day === selected ? 0 : -1}
        ref={(element) => { if (element) dayButtons.current.set(day, element); else dayButtons.current.delete(day) }}
        onClick={() => chooseDay(day)} onKeyDown={(event) => moveFocus(event, day)}
        aria-label={`${dateLabel(day)}. ${entries.length} entries${deadlines ? `, ${deadlines} deadlines` : ''}`}>
        <span className="calendar-day-number">{Number(day.slice(-2))}</span>
        {entries.length > 0 && <span className="calendar-day-count" data-deadline={deadlines > 0 || undefined} aria-hidden="true">
          {deadlines ? '!' : '·'} {entries.length}
        </span>}
        <span className="calendar-day-summaries" aria-hidden="true">
          {entries.slice(0, 2).map((entry) => <span key={entry.id} className={`calendar-summary calendar-summary--${entry.kind}`}>
            {entry.kind === 'due' ? 'Due · ' : entry.kind === 'opens' ? 'Opens · ' : ''}{entry.title}
          </span>)}
          {entries.length > 2 && <small>+{entries.length - 2} more</small>}
        </span>
      </button>
    })}
  </div>
}

function AgendaList({ entries, timezone, origin }) {
  return <ul className="calendar-agenda-list">{entries.map((item) => <li key={item.id}>
    <div className="stack compact-stack">
      <div className="actions"><Badge tone={item.kind === 'due' ? 'warning' : item.kind === 'event' ? 'success' : 'info'}>{item.label}</Badge>
        {item.state && <small className="muted">{item.state}</small>}</div>
      <TextLink to={item.href} state={origin}>{item.title}</TextLink>
    </div>
    {item.instant && <div className="muted"><DeadlineTime value={item.instant} {...{ timezone }} /></div>}
  </li>)}</ul>
}

export function EventCalendarPage({ assigned = false }) {
  const { timezone } = useBranding()
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const origin = useListOrigin()
  const requestedMonth = params.get('month') || ''
  const month = validMonth(requestedMonth) ? requestedMonth : ''
  const selectedCategory = params.get('category')
  const category = Object.hasOwn(calendars, selectedCategory) ? selectedCategory : 'events'
  const layout = params.get('layout') === 'agenda' ? 'agenda' : 'month'
  const requestedPage = Number(params.get('page'))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const { data, error, reload } = useData('calendar/?' + new URLSearchParams({ page, category, ...(month && { month }) }))
  const now = localDate(Date.now(), data?.timezone || timezone)
  const displayed = data?.month || month || now.slice(0, 7)
  const days = monthDays(displayed)
  const selected = days.includes(params.get('day')) ? params.get('day') : days.includes(now) ? now : days[0]
  const index = agendaByDate(data, days, category, (id, day) => eventLink(id, '', assigned) + '?' + new URLSearchParams({
    calendar: displayed, layout, day, calendar_page: page,
  }))
  const populated = days.filter((day) => index.get(day).length > 0)
  const selectedEntries = index.get(selected)
  function update(next) {
    const current = { ...(month && { month }), layout, category, page, day: selected, ...next }
    const query = new URLSearchParams(Object.entries(current).filter(([, value]) => value))
    if (query.toString() !== params.toString()) setParams(query, { state: carriedListOrigin(state) })
  }
  const paginated = Boolean(data?.previous || data?.next)
  return <section className="stack">
    <PageHeader title="Calendar" actions={<BackLink to={eventRoot(assigned)} className="desktop-back-action">{assigned ? 'Assigned events' : 'Events'}</BackLink>} />
    <Card className="stack">
      <CalendarToolbar month={displayed} today={now} {...{ category, layout, update }}
        onMonth={(value, day) => update({ month: value, day: day || `${value}-01`, page: 1 })} />
      {error && <EventError error={error} retry={() => page === 1 ? reload() : update({ page: 1 })} />}
      {!data && !error && <Skeleton label="Loading calendar…" />}
      {data && <>
        {paginated && <p className="muted">Showing entries from page {page}. Browse pages to see all entries for this month.</p>}
        {layout === 'month' && <div className="calendar-layout">
          <MonthCalendar {...{ days, index, selected }} today={now} chooseDay={(day) => update({ day })} />
          <section className="calendar-selected stack compact-stack" aria-live="polite">
            <SectionHeader title={formatPortalDate(selected)} />
            {selectedEntries.length > 0
              ? <AgendaList entries={selectedEntries} timezone={data.timezone} {...{ origin }} />
              : <p className="muted">{paginated ? 'No entries for this date on this page.' : 'Nothing scheduled for this date.'}</p>}
            {populated.some((day) => day > selected) && <Button tone="ghost" onClick={() => update({ day: populated.find((day) => day > selected) })}>
              Next date with entries
            </Button>}
            {populated.length > 0 && <Button tone="outline" onClick={() => update({ layout: 'agenda' })}>See month agenda</Button>}
          </section>
        </div>}
        {layout === 'agenda' && (populated.length ? <div className="stack">
          {populated.map((day) => <section className="calendar-agenda-day stack compact-stack" key={day}>
            <SectionHeader title={formatPortalDate(day)} /><AgendaList entries={index.get(day)} timezone={data.timezone} {...{ origin }} />
          </section>)}
        </div> : <EmptyState title="No calendar entries this month" />)}
        <Pagination {...data} {...{ page }} onChange={(value) => update({ page: value })} />
      </>}
    </Card>
  </section>
}

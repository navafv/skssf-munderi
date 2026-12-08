import { CalendarDays, Clock } from 'lucide-react'
import { formatActivityTime } from '../../lib/branding'
import { availabilityLabels, eventLink, localDate, phaseStates, targetTypes } from '../../lib/events'
import { EventSubmissionAction } from '../ActivityParts'
import { RowActions } from '../overlays'
import { Card, ImagePreview, StatusIndicator, TextLink } from '../ui'

export function EventStatus({ event }) {
  const scheduled = event.scheduled && event.status === 'published'
  return <StatusIndicator status={scheduled ? 'scheduled' : event.status}
    label={!scheduled && event.status === 'published' ? phaseStates[event.time_status] : undefined} />
}

export function EventSchedule({ event, includeTime = false }) {
  const { start_at: start, end_at: end, timezone } = event
  const startDate = localDate(start, timezone)
  const endDate = localDate(end, timezone)
  if (includeTime) return <><time dateTime={start}>{formatActivityTime(start, timezone)}</time>
    {end && end !== start && <> – <time dateTime={end}>{formatActivityTime(end, timezone)}</time></>}</>
  const format = new Intl.DateTimeFormat('en-IN', { timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric' })
  return <time dateTime={startDate}>{endDate && startDate !== endDate
    ? format.formatRange(new Date(start), new Date(end)) : format.format(new Date(start))}</time>
}

export function DeadlineTime({ value, timezone }) {
  return <time dateTime={value}>{formatActivityTime(value, timezone)}</time>
}

export function Deadline({ event, assigned = false }) {
  const state = event.submission_availability
  const late = assigned && event.activity_submission?.late && event.activity_submission.can_submit
  const label = late ? 'Late reports accepted' : event.approaching_deadline && state === 'open' ? 'Due within 7 days'
    : state === 'passed' ? 'Deadline passed' : ['not_open', 'closed', 'cancelled', 'archived', 'scheduled'].includes(state)
      ? availabilityLabels[state] : null
  return <div className="event-deadline">
    <Clock aria-hidden="true" />
    <div><span>Submission deadline </span><DeadlineTime value={event.deadline_at} timezone={event.timezone} />
      {label && <small className={late || event.approaching_deadline || state === 'passed' ? 'event-deadline-warning' : 'muted'}>{label}</small>}
    </div>
  </div>
}

export function RecipientScope({ event }) {
  return <>{event.target_mode === 'all' ? 'All eligible' : 'Selected'} · {targetTypes[event.target_type]}</>
}

export function EventCover({ event, thumbnail = false }) {
  if (!event.cover) return null
  const { url, thumbnail: preview, caption, title } = event.cover
  return <div className={thumbnail ? 'event-thumbnail' : 'event-detail-cover'}>
    <ImagePreview src={thumbnail ? preview || url : url} alt={caption || title || `Cover for ${event.title}`} contain={!thumbnail} />
  </div>
}

export function EventRecord({ event, assigned }) {
  const href = eventLink(event.id, '', assigned)
  const editable = ['draft', 'published'].includes(event.status)
  return <Card as="article" className="event-record">
    <div className="event-record-head">
      <div className="event-record-title">
        <EventStatus {...{ event }} />
        <h2><TextLink to={href}>{event.title}</TextLink></h2>
        <p className="muted">{event.wing_name || 'General activity'}</p>
      </div>
      <EventCover {...{ event }} thumbnail />
    </div>
    <div className="event-record-schedule">
      <span className="inline-icon"><CalendarDays aria-hidden="true" /><EventSchedule {...{ event }} /></span>
      <Deadline {...{ event, assigned }} />
    </div>
    {assigned ? <EventSubmissionAction {...{ event }} /> : <div className="event-record-foot">
      <small className="muted"><RecipientScope {...{ event }} /></small>
      <RowActions label={`Actions for ${event.title}`}>{(close) => <>
        <TextLink to={href} className="menu-item" onClick={close}>Open event</TextLink>
        {editable && <TextLink to={eventLink(event.id, '/edit')} className="menu-item" onClick={close}>Edit event</TextLink>}
        {event.status === 'draft' && <TextLink to={href} state={{ reviewPublication: true }} className="menu-item" onClick={close}>Review publication</TextLink>}
        {event.status === 'published' && <TextLink to={href + '?tab=recipients'} className="menu-item" onClick={close}>Manage recipients</TextLink>}
      </>}</RowActions>
    </div>}
  </Card>
}

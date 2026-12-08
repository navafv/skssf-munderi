import { Alert, AttachmentList, Badge, ImagePreview, PhotoGallery, SectionHeader, StatusIndicator, TextLink, Card } from '../ui'
import { EventText, ReferenceCards } from '../EventParts'
import { activityLink, activityTypes } from '../ActivityParts'
import { eventLink } from '../../lib/events'
import { formatActivityTime } from '../../lib/branding'

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
const day = (value) => dateFormat.format(new Date(value + 'T00:00:00Z'))

export function ActivityDate({ start, end }) {
  if (!start) return 'Date not set'
  return <><time dateTime={start}>{day(start)}</time>{end && end !== start && <> – <time dateTime={end}>{day(end)}</time></>}</>
}

export function ActivityRecord({ activity, zone, timezone }) {
  const title = activity.title || 'Untitled activity'
  const path = activityLink(activity.id, zone)
  const pending = ['submitted', 'under_review', 'resubmitted'].includes(activity.status)
  const edit = !zone && activity.status === 'draft' && activity.window?.can_prepare
  const action = edit ? 'Continue draft' : zone && pending ? 'Open for review'
    : !zone && activity.status === 'correction_requested' ? 'View correction request' : null
  return <Card as="article" className="activity-record stack compact-stack">
    <div className="activity-record-head">
      <div className="stack compact-stack">
        <div className="actions"><StatusIndicator status={activity.status} />
          {activity.is_late && <small className="activity-warning-text">Submitted late</small>}</div>
        <h2><TextLink to={path}>{title}</TextLink></h2>
        {zone && activity.organization && <p>{activity.organization.name} · {activity.organization.kind === 'unit' ? 'Unit' : 'Cluster'}</p>}
      </div>
      {activity.cover && <div className="activity-thumb"><ImagePreview src={activity.cover.thumbnail || activity.cover.url}
        alt={activity.cover.caption || activity.cover.title || `Evidence for ${title}`} /></div>}
    </div>
    <p className="muted"><ActivityDate start={activity.start_date} end={activity.end_date} /> · {activity.wing_name || 'General activity'}</p>
    <p>{activityTypes[activity.activity_type]}{activity.event_title && ` · ${activity.event_title}`}</p>
    {zone && activity.submitted_at && <small className="muted">
      Submitted <time dateTime={activity.submitted_at}>{formatActivityTime(activity.submitted_at, activity.timezone || timezone)}</time>
    </small>}
    {action && <TextLink className="activity-record-action" to={edit ? path + '/edit' : path}>{action}</TextLink>}
  </Card>
}

export function ActivityEvidence({ media }) {
  const photos = media.filter((item) => item.kind === 'photo')
  const documents = media.filter((item) => item.kind === 'document')
  return <section className="stack">
    <SectionHeader title="Evidence" />
    {photos.length > 0 && <PhotoGallery label="Activity photographs" navigation photos={photos.map((item) => ({
      id: item.id, src: item.thumbnail || item.url, alt: item.caption || item.title || 'Activity photograph',
      caption: item.caption || item.title, fullSize: item.url,
    }))} />}
    {documents.length > 0 && <AttachmentList items={documents} label="Supporting PDFs" />}
    {!media.length && <p className="muted">No photos or documents attached.</p>}
  </section>
}

export function ActivityContent({ activity, showEventLink = false, zone = false, heading = 'Activity report' }) {
  const fields = [
    ['Activity date', <ActivityDate start={activity.start_date} end={activity.end_date} />],
    ['Wing', activity.wing_name || 'General activity'],
    ['Assigned event', activity.event && showEventLink
      ? <TextLink to={eventLink(activity.event, '', !zone)}>{activity.event_title || 'Assigned event'}</TextLink>
      : activity.event_title],
    ['Reporting year', activity.reporting_year_name], ['Parent at submission', activity.organization?.parent_cluster_name],
    ['Venue', activity.venue], ['Participants', activity.participant_count],
  ]
  return <div className="activity-read-stack">
    <section className="stack compact-stack">
      <SectionHeader title="Activity details" />
      <dl className="activity-facts">{fields.filter(([, value]) => value || value === 0).map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
    <section className="stack compact-stack">
      <SectionHeader title={heading} />
      {activity.report ? <EventText value={activity.report} /> : <p className="muted">No report entered.</p>}
    </section>
    <ActivityEvidence media={activity.media} />
    {activity.references.some((item) => item.url) && <section className="stack compact-stack">
      <SectionHeader title="Reference links" /><ReferenceCards references={activity.references.filter((item) => item.url)} />
    </section>}
  </div>
}

export function RequirementChecks({ checks, title = 'Submission requirements' }) {
  if (!checks?.length) return null
  const missing = checks.filter(({ ready }) => !ready)
  return <section className="stack compact-stack">
    <SectionHeader {...{ title }} actions={<Badge tone={missing.length ? 'warning' : 'success'}>
      {missing.length ? `${missing.length} to complete` : 'Ready'}
    </Badge>} />
    {missing.length > 0 && <ul className="activity-checks">{missing.map(({ label, message }) =>
      <li key={label}><strong>{label}</strong><p>{message}</p></li>)}</ul>}
    <details className="activity-disclosure">
      <summary>All checks</summary>
      <ul className="activity-checks">{checks.map(({ label, ready }) =>
        <li key={label}>{label} · {ready ? 'Ready' : 'Needs attention'}</li>)}</ul>
    </details>
  </section>
}

export function CorrectionNotice({ remarks, deadline, timezone, reason, children }) {
  return <Alert tone="warning">
    <div className="stack compact-stack">
      <strong>Correction requested</strong>
      <p className="preserve-lines">{remarks}</p>
      {deadline && <p>Due <time dateTime={deadline}>{formatActivityTime(deadline, timezone)}</time></p>}
      {reason && <p>{reason}</p>}
      {children}
    </div>
  </Alert>
}

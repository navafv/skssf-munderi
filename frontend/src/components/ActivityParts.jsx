import { Download, FileText } from 'lucide-react'
import { EventPolicies, EventText, ReferenceCards } from './EventParts'
import { PhotoGallery } from './presentation'
import { Alert, Badge, Button, Card, SectionHeader } from './ui'
import { eventLink } from '../lib/events'

export const activityTypes = { assigned: 'Assigned event', independent: 'Independent activity' }
export const activityStates = {
  draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review', correction_requested: 'Correction Requested',
  resubmitted: 'Resubmitted', approved: 'Approved', rejected: 'Rejected',
}
const stateTone = { approved: 'success', rejected: 'danger', correction_requested: 'warning', under_review: 'info' }
export const activityPath = (id, suffix = '') => `activities/${id}/${suffix}`
export const activityRoot = (zone = false) => zone ? '/activities' : '/my-activities'
export const activityLink = (id, zone = false, suffix = '') => `${activityRoot(zone)}/${id}${suffix}`

export function ActivityBadges({ activity }) {
  return <div className="actions">
    <Badge tone={stateTone[activity.status] || 'neutral'}>{activityStates[activity.status]}</Badge>
    <Badge>{activityTypes[activity.activity_type]}</Badge>
    {activity.is_late && <Badge tone="warning">Submitted late</Badge>}
  </div>
}

export function EventSubmissionAction({ event, compact = false }) {
  const state = event.activity_submission
  if (!state) return null
  const label = { pending: 'Report pending', draft: 'Report draft', submitted: 'Report submitted' }[state.status] || activityStates[state.status]
  return <div className="actions">
    <Badge tone={stateTone[state.status] || 'neutral'}>{label}</Badge>
    {!compact && (state.id ? <Button to={activityLink(state.id, false, state.status === 'draft' && state.can_prepare ? '/edit' : '')}
      tone="secondary" icon={FileText}>{state.status === 'draft' && state.can_prepare ? 'Continue draft' : 'View report'}</Button>
      : state.can_prepare && <Button to={`/my-activities/new?event=${event.id}`} tone="secondary" icon={FileText}>Start report</Button>)}
  </div>
}

export function ActivityEvidence({ media }) {
  const photos = media.filter((item) => item.kind === 'photo')
  const documents = media.filter((item) => item.kind === 'document')
  return <div className="stack">
    {photos.length > 0 && <Card className="stack">
      <SectionHeader title="Activity photographs" />
      <PhotoGallery photos={photos.map((item) => ({
        id: item.id, src: item.thumbnail || item.url, alt: item.caption || item.title || 'Activity photograph',
        caption: item.caption || item.title,
      }))} />
      <div className="actions">{photos.map((item, index) => <Button key={item.id} href={item.url}
        target="_blank" rel="noopener noreferrer" tone="quiet">
        {item.is_cover ? 'Open cover photo' : `Open photo ${index + 1}`}
      </Button>)}</div>
    </Card>}
    {documents.length > 0 && <Card className="stack">
      <SectionHeader title="Supporting documents" />
      <ul className="event-deadline-list">{documents.map((item) => <li key={item.id}>
        <div><strong>{item.title || 'Supporting PDF'}</strong>{item.caption && <p className="muted">{item.caption}</p>}</div>
        <Button href={item.url} tone="secondary" icon={Download}>Download PDF</Button>
      </li>)}</ul>
    </Card>}
    {!media.length && <p className="muted">No photos or documents attached.</p>}
  </div>
}

export function ActivityContent({ activity, showEventLink = false, zone = false }) {
  const fields = [
    ['Reference code', activity.reference_code],
    ['Assigned event', activity.event ? showEventLink ? <Button to={eventLink(activity.event, '', !zone)} tone="quiet">{activity.event_title}</Button>
      : activity.event_title : null],
    ['Organization', activity.organization?.name],
    ['Organization code', activity.organization?.code],
    ['Parent Cluster', activity.organization?.parent_cluster_name],
    ['Wing', activity.wing_name || 'General activity'],
    ['Category', activity.category_name], ['Committee term', activity.term_name], ['Reporting period', activity.reporting_period_name],
    ['Start date', activity.start_date], ['End date', activity.end_date], ['Venue', activity.venue],
    ['Participant count', activity.participant_count], ['Organizer', activity.organizer], ['Contact', activity.contact],
  ]
  return <section className="stack">
    <Card className="stack">
      <SectionHeader title="Activity details" />
      {activity.summary && <p>{activity.summary}</p>}
      <dl className="detail-grid">{fields.filter(([, value]) => value !== null && value !== '' && value !== undefined)
        .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </Card>
    <Card className="stack">
      <SectionHeader title="Activity report" />
      {activity.report ? <EventText value={activity.report} /> : <p className="muted">No report entered.</p>}
    </Card>
    <ActivityEvidence media={activity.media} />
    {activity.references.some((item) => item.url) && <section className="stack">
      <SectionHeader title="Reference links" /><ReferenceCards references={activity.references.filter((item) => item.url)} />
    </section>}
  </section>
}

export function SubmissionChecklist({ preview, correction = false }) {
  return <div className="stack">
    <div className="stack">
      {!preview.window.can_submit && <Alert tone="warning">{preview.window.reason}</Alert>}
      {preview.window.can_submit && preview.window.late && <Alert tone="warning">
        {correction ? 'The original submission was late. That classification is retained.' : 'This report will be recorded as late.'}</Alert>}
      <RequirementChecks checks={preview.checks} />
    </div>
    <EventPolicies scoring={preview.policies.scoring} submission={preview.policies.submission} />
  </div>
}

export function RequirementChecks({ checks, title = 'Submission checklist' }) {
  return <Card className="stack">
      <SectionHeader {...{ title }} />
      <ul className="activity-checks">{checks.map((check) => <li key={check.label}>
        <div className="actions"><strong>{check.label}</strong><Badge tone={check.ready ? 'success' : 'warning'}>{check.ready ? 'Ready' : 'Needs attention'}</Badge></div>
        {!check.ready && <p className="muted">{check.message}</p>}
      </li>)}</ul>
    </Card>
}

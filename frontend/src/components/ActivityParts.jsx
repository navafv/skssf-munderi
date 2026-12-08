import { FileText } from 'lucide-react'
import { EventPolicies, EventText, ReferenceCards } from './EventParts'
import { Alert, AttachmentList, Badge, Button, Card, ContentSection, PhotoGallery, SectionHeader, StatusIndicator } from './ui'
import { eventLink } from '../lib/events'

export const activityTypes = { assigned: 'Assigned event', independent: 'Independent activity' }
export const activityStates = {
  draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review', correction_requested: 'Correction Requested',
  resubmitted: 'Resubmitted', approved: 'Approved', rejected: 'Rejected',
}
export const activityPath = (id, suffix = '') => `activities/${id}/${suffix}`
export const activityRoot = (zone = false) => zone ? '/activities' : '/my-activities'
export const activityLink = (id, zone = false, suffix = '') => `${activityRoot(zone)}/${id}${suffix}`

export function ActivityBadges({ activity }) {
  return <div className="actions">
    <StatusIndicator status={activity.status} />
    <small className="muted">{activityTypes[activity.activity_type]}</small>
    {activity.is_late && <Badge tone="warning">Submitted late</Badge>}
  </div>
}

export function EventSubmissionAction({ event, compact = false, primary = false }) {
  const state = event.activity_submission
  if (!state) return null
  const editable = state.status === 'draft' && state.can_prepare
  const label = { pending: 'Report pending', draft: 'Report draft', submitted: 'Report submitted' }[state.status] || activityStates[state.status]
  const action = state.id ? editable ? 'Continue draft' : state.status === 'correction_requested' ? 'View correction request' : 'View report'
    : state.can_prepare ? state.can_submit ? 'Prepare report' : 'Start draft' : null
  const to = state.id ? activityLink(state.id, false, editable ? '/edit' : '') : `/my-activities/new?event=${event.id}`
  return <div className="event-report-state">
    <div className="stack compact-stack"><StatusIndicator status={state.status} label={label} />
      {state.reason && <small className="muted">{state.reason}</small>}
    </div>
    {!compact && action && <Button {...{ to }} tone={primary ? 'primary' : 'secondary'} icon={FileText}>{action}</Button>}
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
        caption: item.caption || item.title, fullSize: item.url, fullSizeLabel: item.is_cover ? 'Open cover photo' : 'Open photo',
      }))} />

    </Card>}
    {documents.length > 0 && <ContentSection title="Supporting documents">
      <AttachmentList items={documents} label="Supporting documents" />
    </ContentSection>}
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
    ['Reporting year', activity.reporting_year_name],
    ['Start date', activity.start_date], ['End date', activity.end_date], ['Venue', activity.venue],
    ['Participant count', activity.participant_count],
  ]
  return <section className="stack">
    <Card className="stack">
      <SectionHeader title="Activity details" />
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
    <EventPolicies scoring={preview.policies.scoring} submission={preview.policies.submission}
      latePolicyApplicable={preview.activity?.activity_type !== 'independent'} />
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

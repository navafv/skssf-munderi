import { FileText } from 'lucide-react'
import { Button, StatusIndicator } from './ui'

export const activityTypes = { assigned: 'Assigned event', independent: 'Independent activity' }
export const activityStates = {
  draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review', correction_requested: 'Correction Requested',
  resubmitted: 'Resubmitted', approved: 'Approved', rejected: 'Rejected',
}
export const activityPath = (id, suffix = '') => `activities/${id}/${suffix}`
export const activityRoot = (zone = false) => zone ? '/activities' : '/my-activities'
export const activityLink = (id, zone = false, suffix = '') => `${activityRoot(zone)}/${id}${suffix}`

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

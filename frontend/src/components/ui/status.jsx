import { Archive, Check, CirclePause, Clock, File, RotateCcw, X } from 'lucide-react'

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge--${tone}`}>{children}</span>
}

export const statuses = {
  active: ['Active', 'success', Check],
  inactive: ['Inactive', 'neutral', CirclePause],
  suspended: ['Suspended', 'warning', CirclePause],
  archived: ['Archived', 'neutral', Archive],
  draft: ['Draft', 'neutral', File],
  scheduled: ['Scheduled', 'info', Clock],
  published: ['Published', 'success', Check],
  closed: ['Closed', 'neutral', CirclePause],
  cancelled: ['Cancelled', 'danger', X],
  submitted: ['Submitted', 'info', File],
  under_review: ['Under review', 'info', Clock],
  correction_requested: ['Correction requested', 'warning', RotateCcw],
  resubmitted: ['Resubmitted', 'info', RotateCcw],
  approved: ['Approved', 'success', Check],
  rejected: ['Rejected', 'danger', X],
  assigned: ['Assigned', 'success', Check],
  withdrawn: ['Withdrawn', 'warning', X],
}

export function StatusIndicator({ status, label, tone }) {
  const [text, semantic, Icon] = statuses[status] ?? [status, 'neutral']
  return <Badge tone={tone || semantic}>{Icon && <Icon aria-hidden="true" />}{label ?? text}</Badge>
}

export function NotificationIndicator({ count }) {
  return count > 0 ? <span className="notification-indicator" aria-hidden="true">{count > 99 ? '99+' : count}</span> : null
}

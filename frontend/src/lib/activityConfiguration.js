export const configRoot = '/activity-configuration'
export const configApi = (section, id) => `activity-config/${section}/${id ? `${id}/` : ''}`
export const configLink = (section, suffix = '') => `${configRoot}/${section}${suffix}`

export const sections = {
  wings: { title: 'Wings', noun: 'wing', description: 'Configurable activity wings. General activity can leave the wing blank.' },
  categories: { title: 'Categories', noun: 'category', description: 'Categories apply to general and wing-based activity.' },
  periods: { title: 'Reporting periods', noun: 'period', description: 'Group activity into periods within a committee term.' },
  scoring: { title: 'Scoring policies', noun: 'scoring policy', description: 'Wing defaults take precedence over category defaults, then the general default for the activity type.' },
  submissions: { title: 'Submission requirements', noun: 'submission requirement', description: 'Configure separate defaults for assigned events and independent activity.' },
}

export const activityTypes = { assigned: 'Assigned event', independent: 'Independent activity' }
export const periodTypes = { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual', custom: 'Custom' }
export const scopes = { general: 'General', wing: 'Wing', category: 'Category' }
export const pointModes = { fixed: 'Fixed points', reviewer: 'Reviewer-awarded points' }
export const lateModes = { reject: 'Reject late submissions', allow: 'Allow late submissions', grace: 'Allow within grace period' }

export const requestFields = {
  require_title: 'Activity title', require_description: 'Description',
  require_activity_date: 'Activity date', require_venue: 'Venue',
  require_participant_count: 'Participant count', require_photos: 'Photos',
  require_instagram: 'Instagram reference links', require_documents: 'Supporting documents',
}
export const settingLabels = {
  eligible: 'Eligible for points', mode: 'Scoring mode', fixed_points: 'Fixed points',
  max_points: 'Maximum points', late_deduction: 'Late-submission deduction',
  ...requestFields, min_photos: 'Minimum photos', max_photos: 'Maximum photos',
  max_attachments: 'Maximum supporting documents', max_photo_mb: 'Photo size limit (MB)',
  max_attachment_mb: 'Document size limit (MB)', late_policy: 'Late-submission policy',
  grace_days: 'Grace days', allow_corrections: 'Allow corrections', allow_resubmission: 'Allow resubmission',
}

export const scoringDefaults = {
  eligible: true, mode: 'fixed', fixed_points: '', max_points: '', late_deduction: '',
}
export const submissionDefaults = {
  ...Object.fromEntries(Object.keys(requestFields).map((key) => [key, key === 'require_title'])),
  min_photos: 0, max_photos: 10, max_attachments: 5, max_photo_mb: 2, max_attachment_mb: 2,
  late_policy: 'reject', grace_days: '', allow_corrections: true, allow_resubmission: false,
}

export const statusText = { active: 'Active', inactive: 'Inactive', archived: 'Archived', open: 'Open', closed: 'Closed' }
export const statusTone = { active: 'success', inactive: 'warning', archived: 'neutral', open: 'success', closed: 'neutral' }

export function isPolicy(section) { return section === 'scoring' || section === 'submissions' }
export function stateOf(record, policy) { return policy ? (record.is_active ? 'active' : 'inactive') : record.status }

export function scoringValues(settings, eligible = settings.eligible) {
  return {
    eligible, mode: eligible ? settings.mode : null,
    fixed_points: eligible && settings.mode === 'fixed' ? settings.fixed_points : null,
    max_points: eligible && settings.mode === 'reviewer' ? settings.max_points : null,
    late_deduction: eligible && settings.late_deduction !== '' ? settings.late_deduction : null,
  }
}

export function submissionValues(settings) {
  const values = { ...settings }
  if (values.late_policy !== 'grace') values.grace_days = null
  if (!values.require_photos) values.min_photos = 0
  return values
}

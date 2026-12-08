export const configRoot = '/activity-configuration'
export const configApi = (section, id) => `${section === 'years' ? 'reporting-years' : section}/${id ? `${id}/` : ''}`
export const configLink = (section, suffix = '') => `${configRoot}/${section}${suffix}`

export const sections = {
  wings: { title: 'Wings', noun: 'Wing' },
  years: { title: 'Reporting years', noun: 'reporting year' },
}

export const pointModes = { fixed: 'Fixed points', reviewer: 'Reviewer-awarded points' }
export const lateModes = { reject: 'Reject late submissions', allow: 'Allow late submissions', grace: 'Allow within grace period' }

export const requestFields = {
  require_title: 'Activity title', require_description: 'Description',
  require_activity_date: 'Activity date', require_venue: 'Venue',
  require_participant_count: 'Participant count', require_photos: 'Photos',
  require_instagram: 'Instagram reference links', require_documents: 'Supporting documents',
}
export const settingLabels = {
  eligible: 'Eligible for points', default_points: 'Suggested points', mode: 'Scoring mode', fixed_points: 'Fixed points',
  max_points: 'Maximum points', late_deduction: 'Late-submission deduction',
  ...requestFields, min_photos: 'Minimum photos', max_photos: 'Maximum photos',
  max_attachments: 'Maximum supporting documents', max_photo_mb: 'Photo size limit (MB)',
  max_attachment_mb: 'Document size limit (MB)', late_policy: 'Late-submission policy',
  grace_days: 'Grace days', allow_corrections: 'Allow corrections', allow_resubmission: 'Allow resubmission',
}

export const statusText = { active: 'Active', inactive: 'Inactive', archived: 'Archived' }
export const statusTone = { active: 'success', inactive: 'warning', archived: 'neutral' }

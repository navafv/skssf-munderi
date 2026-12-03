export const eventPath = (id, suffix = '') => `events/${id}/${suffix}`
export const eventLink = (id, suffix = '') => `/events/${id}${suffix}`
export const eventStates = { draft: 'Draft', published: 'Published', closed: 'Closed', cancelled: 'Cancelled', archived: 'Archived' }
export const eventTones = { draft: 'neutral', published: 'success', closed: 'neutral', cancelled: 'warning', archived: 'neutral' }
export const targetTypes = { cluster: 'Cluster only', unit: 'Unit only', both: 'Clusters and Units' }
export const deadlineStates = { not_open: 'Submission opens later', open: 'Deadline ahead', passed: 'Deadline passed' }
export const phaseStates = { upcoming: 'Upcoming', ongoing: 'Ongoing', ended: 'Ended' }

export function localDateTime(value, zone) {
  if (!value) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const result = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${result.year}-${result.month}-${result.day}T${result.hour}:${result.minute}`
}

export function localDate(value, zone) { return localDateTime(value, zone).slice(0, 10) }

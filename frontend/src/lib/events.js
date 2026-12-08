export const eventPath = (id, suffix = '') => `events/${id}/${suffix}`
export const eventRoot = (assigned = false) => assigned ? '/assigned-events' : '/events'
export const eventLink = (id, suffix = '', assigned = false) => `${eventRoot(assigned)}/${id}${suffix}`
export const eventStates = { draft: 'Draft', published: 'Published', closed: 'Closed', cancelled: 'Cancelled', archived: 'Archived' }
export const targetTypes = { cluster: 'Clusters only', unit: 'Units only', both: 'Clusters and Units' }
export const deadlineStates = { not_open: 'Submission opens later', open: 'Deadline ahead', passed: 'Deadline passed' }
export const phaseStates = { upcoming: 'Upcoming', ongoing: 'Ongoing', ended: 'Ended' }
export const assignedViews = {
  all: 'All assigned', upcoming: 'Upcoming', ongoing: 'Ongoing', accepting: 'Open for submissions',
  approaching: 'Due within 7 days', deadline_passed: 'Deadline passed', closed: 'Closed',
  cancelled: 'Cancelled',
  pending_submission: "Pending submissions",
}
export const availabilityLabels = {
  not_open: 'Submissions open later', open: 'Open for submissions', passed: 'Deadline passed',
  closed: 'Closed', cancelled: 'Cancelled', archived: 'Archived', scheduled: 'Scheduled', draft: 'Draft',
}

export function localDateTime(value, zone) {
  if (!value) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const result = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${result.year}-${result.month}-${result.day}T${result.hour}:${result.minute}`
}

export function localDate(value, zone) { return localDateTime(value, zone).slice(0, 10) }

export const calendarMonth = /^(19[0-9]{2}|[2-9][0-9]{3})-(0[1-9]|1[0-2])$/u

export function eventCalendarBack(params, assigned) {
  const month = params.get('calendar') || ''
  if (!calendarMonth.test(month) || month > '9998-12') return null
  const query = new URLSearchParams({ month, layout: params.get('layout') === 'agenda' ? 'agenda' : 'month' })
  const day = params.get('day')
  if (day?.startsWith(month + '-') && /^\d{4}-\d{2}-\d{2}$/u.test(day)) query.set('day', day)
  const page = Number(params.get('calendar_page'))
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page))
  return eventRoot(assigned) + '/calendar?' + query
}

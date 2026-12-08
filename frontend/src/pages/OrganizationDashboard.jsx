import { CalendarDays, ClipboardList, FilePlus, RotateCcw } from 'lucide-react'
import { ActionCentre, DashboardDeadlines, DashboardMetrics, DashboardState, RecentAnnouncements } from '../components/dashboard/DashboardSections'
import { Button, PageHeader } from '../components/ui'
import { EventUpdateList } from '../components/EventParts'
import { activityLink } from '../components/ActivityParts'
import { eventLink, eventRoot } from '../lib/events'
import { pointText } from '../lib/points'
import { useData } from '../lib/useData'

const root = eventRoot(true)

function deadlineRow(event) {
  const href = eventLink(event.id, '', true)
  const state = event.activity_submission
  if (state?.id && state.status === 'draft' && state.can_prepare) {
    return { ...event, href, actionHref: activityLink(state.id, false, '/edit'), actionLabel: 'Continue draft' }
  }
  if (state?.id) {
    return { ...event, href, actionHref: activityLink(state.id), actionLabel: state.status === 'correction_requested' ? 'View correction' : 'View report' }
  }
  if (state?.can_prepare) return { ...event, href, actionHref: `/my-activities/new?event=${event.id}`,
    actionLabel: state.can_submit ? 'Prepare submission' : 'Start draft' }
  return { ...event, href }
}

export function OrganizationDashboard() {
  const { data, error, reload } = useData('dashboard/')
  const kind = data?.organization.kind
  const rank = kind ? data.performance.rankings[kind]?.own?.rank : null
  return <section className="dashboard-workspace stack">
    <PageHeader title="Home" actions={<>
      <Button to="/my-activities/new" icon={FilePlus}>New activity</Button>
    </>} />
    {data ? <>
      <ActionCentre items={[
        { label: 'Corrections requested', to: '/my-activities?status=correction_requested', count: data.activities.correction_requested, icon: RotateCcw },
        { label: 'Assigned reports pending', to: `${root}?view=pending_submission`, count: data.activities.pending_assigned, icon: CalendarDays },
        { label: 'Activity drafts', to: '/my-activities?status=draft', count: data.activities.draft, icon: ClipboardList },
      ]} />
      <DashboardMetrics items={[
        { label: 'Net points', value: pointText(data.performance.points.net), to: '/my-points', detail: 'All reporting years' },
        { label: 'Current rank', value: rank, to: '/rankings', detail: rank != null ? (kind === 'cluster' ? 'Among Clusters' : 'Among Units') : 'Unavailable' },
      ]} />
      <div className="dashboard-panels">
        <DashboardDeadlines rows={data.next_deadlines.map(deadlineRow)} to={root + '?view=approaching'} timezone={data.timezone} />
        <RecentAnnouncements rows={data.announcements} timezone={data.timezone} />
      </div>
      {data.updates.length > 0 && <details className="dashboard-updates">
        <summary>Recent event changes</summary>
        <EventUpdateList updates={data.updates} timezone={data.timezone} showEvent />
      </details>}
    </> : <DashboardState {...{ error, reload }} label="Loading your workspace…" />}
  </section>
}

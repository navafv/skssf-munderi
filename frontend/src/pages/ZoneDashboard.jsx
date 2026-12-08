import { CalendarDays, ClipboardList, Megaphone, Network, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { ActivityChoice } from '../components/ActivityChoice'
import { AnalyticsChart } from '../components/AnalyticsChart'
import { ActionCentre, DashboardDeadlines, DashboardMetrics, DashboardState, RecentAnnouncements } from '../components/dashboard/DashboardSections'
import { Button, Card, PageHeader, SectionHeader } from '../components/ui'
import { useBranding } from '../lib/branding'
import { useData } from '../lib/useData'

function Participation({ initial }) {
  const [chooseYear, setChooseYear] = useState(false)
  const [year, setYear] = useState('')
  const [yearName, setYearName] = useState('')
  const request = useData(year ? 'dashboard/?' + new URLSearchParams({ reporting_year: year }) : null)
  const groups = year ? request.data?.performance.participation : initial
  const rows = groups ? ['cluster', 'unit'].map((kind) => {
    const row = groups[kind]
    const label = kind === 'cluster' ? 'Clusters' : 'Units'
    return { label, value: row.completion_rate, completed: row.completed, eligible: row.eligible }
  }) : []
  const scope = year ? year === 'unassigned' ? 'Unassigned' : yearName || 'Selected reporting year' : 'All reporting years'
  return <section className="stack compact-stack">
    <SectionHeader title="Participation" description={scope} actions={<Button tone="ghost" onClick={() => setChooseYear((value) => !value)}
      aria-expanded={chooseYear}>Reporting year</Button>} />
    {chooseYear && <ActivityChoice name="reporting_year" label="Reporting year" value={year} fallbackLabel={yearName} endpoint="reporting-years/"
      queryParams={{ choice: '1' }} paginated emptyLabel="All reporting years" extra={<option value="unassigned">Unassigned</option>}
      onChange={(selected, option) => { setYear(selected); setYearName(option?.name || '') }} />}
    {groups ? <>
      {rows.some((row) => row.value != null)
        ? <AnalyticsChart title="Assigned-event completion" rows={rows} suffix="%" />
        : <Card><p className="muted">No eligible assignments in this period.</p></Card>}
      {rows.some((row) => row.eligible > 0) && <p className="muted dashboard-participation-note">
        {rows.map((row) => `${row.label}: ${row.completed} of ${row.eligible} completed`).join(' · ')}
      </p>}
    </> : <DashboardState error={request.error} reload={request.reload} label="Loading reporting-year participation…" />}
    <Button to={year ? '/analytics?' + new URLSearchParams({ reporting_year: year }) : '/analytics'} tone="ghost">Open analytics</Button>
  </section>
}

export function ZoneDashboard({ user }) {
  const { data, error, reload } = useData('dashboard/')
  const { timezone } = useBranding()
  const summary = data?.performance.summary
  return <section className="dashboard-workspace stack">
    <PageHeader title="Dashboard" actions={<>
      <Button to="/events/new" icon={CalendarDays}>Create event</Button>
      <Button to="/clusters/new" tone="secondary" icon={Network}>Add Cluster</Button>
      <Button to="/announcements/new" tone="ghost" icon={Megaphone}>New announcement</Button>
    </>} />
    {data ? <>
      <DashboardMetrics items={[
        { label: 'Active Clusters', value: data.clusters.active, to: '/organizations?status=active' },
        { label: 'Active Units', value: data.units.active, to: '/organizations?section=units&status=active',
          detail: data.blocked_active_units > 0 ? `${data.blocked_active_units} blocked by parent Cluster` : undefined },
        { label: 'Ongoing events', value: data.performance.events.ongoing },
        { label: 'Awaiting review', value: summary.pending },
      ]} />
      <div className="dashboard-panels">
        <ActionCentre items={[
          { label: 'Review queue', to: '/activities?status=pending', icon: ClipboardList },
          { label: 'Resubmitted activities', to: '/activities?status=resubmitted', count: summary.resubmitted, icon: RotateCcw },
          { label: 'Event drafts', to: '/events?status=draft', icon: CalendarDays },
        ]} />
        <DashboardDeadlines rows={data.performance.deadlines.map((row) => ({
          ...row, status: 'published', href: `/events/${row.id}`, actionLabel: 'Manage event',
        }))} to="/events/calendar" viewLabel="Calendar" timezone={timezone} />
        <RecentAnnouncements rows={data.announcements} timezone={timezone} />
        <Participation initial={data.performance.participation} />
      </div>
    </> : <DashboardState {...{ error, reload }} label="Loading Zone dashboard…" />}
    <div className="dashboard-utilities"><Button to="/activity" tone="ghost">Audit history</Button>
      {user.is_staff && <Button href="/admin/" tone="ghost">Django admin</Button>}</div>
  </section>
}

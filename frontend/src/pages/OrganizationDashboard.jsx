import { DashboardAnnouncements } from "./Announcements"
import { DashboardPerformance } from "./Analytics"
import { Building2, CalendarDays, ClipboardList, List, Wallet } from 'lucide-react'
import { Link } from 'react-router'
import { Deadline, EventError, EventUpdateList } from '../components/EventParts'
import { EventSubmissionAction } from "../components/ActivityParts"
import { Badge, Button, Card, PageHeader, SectionHeader, Skeleton, StatCard } from '../components/ui'
import { assignedViews, eventLink, eventRoot } from '../lib/events'
import { profileName, roleNames } from '../lib/navigation'
import { useData } from '../lib/useData'

const metricLabels = { total: 'Total assigned events', ...assignedViews }
const root = eventRoot(true)

function viewLink(key) { return key === 'total' ? root : `${root}?view=${key}` }

export function OrganizationDashboard({ user }) {
  const { data, error, reload } = useData('dashboard/')
  if (error) return <EventError error={error} retry={reload} />
  if (!data) return <Skeleton label="Loading organization dashboard…" />
  const { organization, counts } = data
  return <section className="stack">
    <PageHeader title={`${roleNames[organization.kind]} dashboard`} description={`Welcome, ${profileName(user)}.`} />
    <Card className="stack workspace-summary">
      <div className="organization-dashboard-header">
        <div>
          <h2>{organization.name}</h2>
          <div className="actions"><Badge>{roleNames[organization.kind]}</Badge><span>{organization.code}</span></div>
          {organization.parent_cluster_name && <p className="muted">Parent Cluster: {organization.parent_cluster_name}</p>}
        </div>
      </div>
      <div className="actions">
        <Button to={root} icon={List}>Assigned Events</Button>
        <Button to={`${root}/calendar`} tone="secondary" icon={CalendarDays}>Event Calendar</Button>
        <Button to="/organization" tone="secondary" icon={Building2}>My Organization</Button>
        <Button to="/my-activities" tone="secondary">My Activities</Button>
      </div>
    </Card>
    <section className="stack">
      <SectionHeader title="Needs your attention" />
      <div className="event-metrics">
        <Link to={viewLink('approaching')} className="event-metric-link">
          <StatCard title="Due within seven days" value={counts.approaching} icon={CalendarDays} />
        </Link>
        <Link to={viewLink('pending_submission')} className="event-metric-link">
          <StatCard title="Pending event reports" value={data.activities.pending_assigned} icon={ClipboardList} />
        </Link>
        <Link to="/my-activities?status=correction_requested" className="event-metric-link">
          <StatCard title="Corrections requested" value={data.activities.correction_requested} icon={ClipboardList} />
        </Link>
        <Link to="/my-points" className="event-metric-link"><StatCard title="Net points" value={data.performance.points.net} icon={Wallet} /></Link>
      </div>
    </section>
    <div className="dashboard-grid">
      <Card className="stack">
        <SectionHeader title="Upcoming deadlines" actions={<Button to={viewLink('approaching')} tone="quiet">View deadlines</Button>} />
        {data.next_deadlines.length ? <ul className="event-deadline-list">{data.next_deadlines.map((event) => <li key={event.id}>
          <Button to={eventLink(event.id, '', true)} tone="quiet">{event.title}</Button>
          <Deadline {...{ event }} assigned />
          <EventSubmissionAction {...{ event }} compact />
        </li>)}</ul> : <p className="muted">No assigned deadlines in the next seven days.</p>}
      </Card>
    </div>
    <DashboardAnnouncements rows={data.announcements} />
    <DashboardPerformance performance={data.performance} />
    <Card className="stack">
      <details className="metric-details">
        <summary>All assignment and report totals</summary>
        <div className="metric-sections">
          <section className="stack"><SectionHeader title="Assigned events" />
            <div className="event-metrics">{Object.entries(counts).map(([key, value]) =>
              <Link key={key} to={viewLink(key)} className="event-metric-link"><StatCard title={metricLabels[key]} value={value} /></Link>)}</div>
          </section>
          <section className="stack"><SectionHeader title="Activity reports" />
            <div className="event-metrics">{[
              ['total', 'Total activities'], ['draft', 'Draft activities'], ['pending', 'Pending review'],
              ['approved', 'Approved activities'], ['rejected', 'Rejected activities'],
            ].map(([key, title]) => <Link key={key} to={key === 'total' ? '/my-activities' : '/my-activities?status=' + key}
              className="event-metric-link"><StatCard {...{ title }} value={data.activities[key]} /></Link>)}</div>
          </section>
        </div>
      </details>
    </Card>
    <Card className="stack">
      <SectionHeader title="Recent event updates" />
      <EventUpdateList updates={data.updates} timezone={data.timezone} showEvent />
    </Card>
  </section>
}

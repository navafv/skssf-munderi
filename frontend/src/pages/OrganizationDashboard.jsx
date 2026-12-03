import { DashboardAnnouncements } from "./Announcements"
import { DashboardPerformance } from "./Analytics"
import { Building2, CalendarDays, List, UsersRound } from 'lucide-react'
import { Link } from 'react-router'
import { Deadline, EventError, EventUpdateList } from '../components/EventParts'
import { EventSubmissionAction } from "../components/ActivityParts"
import { Badge, Button, Card, EmptyState, ImagePreview, PageHeader, SectionHeader, Skeleton, StatCard } from '../components/ui'
import { assignedViews, eventLink, eventRoot } from '../lib/events'
import { profileName, roleNames } from '../lib/navigation'
import { useData } from '../lib/useData'
import { EventDirectoryCard } from './EventDirectory'

const metricLabels = { total: 'Total assigned events', ...assignedViews }
const root = eventRoot(true)

function viewLink(key) { return key === 'total' ? root : `${root}?view=${key}` }

export function OrganizationDashboard({ user }) {
  const { data, error, reload } = useData('events/assigned/dashboard/')
  if (error) return <EventError error={error} retry={reload} />
  if (!data) return <Skeleton label="Loading organization dashboard…" />
  const { organization, committee, counts } = data
  return <section className="stack">
    <PageHeader title="Dashboard" description={`Welcome, ${profileName(user)}.`} />
    <Card className="stack">
      <div className="organization-dashboard-header">
        {organization.logo_url && <div className="organization-logo">
          <ImagePreview src={organization.logo_url} alt={`${organization.name} logo`} />
        </div>}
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
        <Button to="/committees" tone="secondary" icon={UsersRound}>My Committee</Button>
        <Button to="/my-activities" tone="secondary">My Activities</Button>
      </div>
    </Card>
    <div className="event-metrics">
      {Object.entries(counts).map(([key, value]) => <Link key={key} to={viewLink(key)} className="event-metric-link">
        <StatCard title={metricLabels[key]} value={value} />
      </Link>)}
    </div>
    <div className="event-metrics">
      <Link to="/my-activities" className="event-metric-link"><StatCard title="Total activities" value={data.activities.total} /></Link>
      <Link to="/my-activities?status=draft" className="event-metric-link"><StatCard title="Draft activities" value={data.activities.draft} /></Link>
      <Link to="/my-activities?status=pending" className="event-metric-link"><StatCard title="Pending review" value={data.activities.pending} /></Link>
      <Link to="/my-activities?status=correction_requested" className="event-metric-link"><StatCard title="Corrections requested" value={data.activities.correction_requested} /></Link>
      <Link to="/my-activities?status=approved" className="event-metric-link"><StatCard title="Approved activities" value={data.activities.approved} /></Link>
      <Link to="/my-activities?status=rejected" className="event-metric-link"><StatCard title="Rejected activities" value={data.activities.rejected} /></Link>
      <Link to="/my-points" className="event-metric-link"><StatCard title="Net points" value={data.points.net} /></Link>
      <Link to={root + "?view=pending_submission"} className="event-metric-link"><StatCard title="Pending event reports" value={data.activities.pending_assigned} /></Link>
    </div>
    <DashboardAnnouncements />
    <DashboardPerformance />
    <div className="dashboard-grid">
      <Card className="stack">
        <SectionHeader title="Upcoming deadlines" actions={<Button to={viewLink('approaching')} tone="quiet">View deadlines</Button>} />
        {data.next_deadlines.length ? <ul className="event-deadline-list">{data.next_deadlines.map((event) => <li key={event.id}>
          <Button to={eventLink(event.id, '', true)} tone="quiet">{event.title}</Button>
          <Deadline {...{ event }} assigned />
          <EventSubmissionAction {...{ event }} compact />
        </li>)}</ul> : <p className="muted">No assigned deadlines in the next seven days.</p>}
      </Card>
      <Card className="stack">
        <SectionHeader title="Current committee" actions={<Button to="/committees" tone="quiet">Open committee</Button>} />
        {committee.term ? <>
          <h3>{committee.term}</h3>
          <div className="actions"><Badge tone="success">{committee.active} active</Badge><Badge>{committee.total} members</Badge></div>
        </> : <p className="muted">There is no active committee term.</p>}
      </Card>
    </div>
    <section className="stack">
      <SectionHeader title="Featured assigned events" actions={<Button to={viewLink('featured')} tone="secondary">View featured events</Button>} />
      {data.featured_events.length ? <div className="event-cards">
        {data.featured_events.map((event) => <EventDirectoryCard key={event.id} {...{ event }} assigned />)}
      </div> : <EmptyState title="No featured events assigned" />}
    </section>
    <Card className="stack">
      <SectionHeader title="Recent event updates" />
      <EventUpdateList updates={data.updates} timezone={data.timezone} showEvent />
    </Card>
  </section>
}

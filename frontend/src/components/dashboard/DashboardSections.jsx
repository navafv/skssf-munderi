import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { AccessDenied, Button, Card, ErrorState, NetworkError, SectionHeader, Skeleton, StatusIndicator } from '../ui'
import { formatActivityTime } from '../../lib/branding'
import { DeadlineTime } from '../events/EventRecord'

export function DashboardState({ error, reload, label }) {
  if (!error) return <Skeleton label={label} lines={4} />
  if (error.status === 403) return <AccessDenied description="Your account cannot load this dashboard." />
  return navigator.onLine ? <ErrorState title="Dashboard unavailable" description={error.message} retry={reload} />
    : <NetworkError retry={reload} />
}

export function DashboardMetrics({ items }) {
  return <dl className="dashboard-kpis">{items.map(({ label, value, to, detail }) => <div key={label}>
    <dt>{label}</dt>
    <dd>{to && value != null ? <Link to={to} aria-label={`${label}: ${value}`}>{value}</Link> : value ?? '—'}</dd>
    {detail && <dd className="dashboard-kpi-note">{detail}</dd>}
  </div>)}</dl>
}

export function ActionCentre({ items }) {
  return <Card className="stack compact-stack">
    <SectionHeader title="Needs attention" />
    <ul className="dashboard-queue">{items.map(({ to, label, count, icon: Icon }) => <li key={label}>
      <Link className="dashboard-row-link" to={to}>
        {Icon && <Icon aria-hidden="true" />}<span>{label}</span>
        {count != null && <strong>{count}</strong>}<ArrowRight aria-hidden="true" />
      </Link>
    </li>)}</ul>
  </Card>
}

export function DashboardDeadlines({ rows, to, timezone, viewLabel = 'View events' }) {
  return <Card className="stack compact-stack">
    <SectionHeader title="Upcoming deadlines" actions={<Button to={to} tone="ghost">{viewLabel}</Button>} />
    {rows.length ? <ul className="dashboard-queue">{rows.map((row) => <li key={row.id} className="dashboard-deadline">
      <div><Link to={row.href} className="dashboard-record-title">{row.title}</Link>
        <DeadlineTime value={row.deadline_at} timezone={row.timezone || timezone} />
        <StatusIndicator status={row.status} />
      </div>
      <Button to={row.actionHref || row.href} tone="secondary">{row.actionLabel || 'Open event'}</Button>
    </li>)}</ul> : <p className="muted">No upcoming submission deadlines.</p>}
  </Card>
}

export function RecentAnnouncements({ rows, timezone }) {
  return <Card className="stack compact-stack">
    <SectionHeader title="Announcements" actions={<Button to="/announcements" tone="ghost">View all</Button>} />
    {rows.length > 0 ? <ul className="dashboard-queue">{rows.map((row) => <li key={row.id}>
      <Link className="dashboard-row-link" to={`/announcements/${row.id}`}>
        <span>{row.title}{row.visible_at && <time dateTime={row.visible_at}>{formatActivityTime(row.visible_at, timezone)}</time>}</span>
        <ArrowRight aria-hidden="true" />
      </Link>
    </li>)}</ul> : <p className="muted">No announcements yet.</p>}
  </Card>
}

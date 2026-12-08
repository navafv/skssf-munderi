import { DashboardAnnouncements } from "./Announcements"
import { DashboardPerformance } from "./Analytics"
import { Building2, Network, Plus } from 'lucide-react'
import { Button, Card, DataTable, EmptyState, ErrorState, SectionHeader, Skeleton, StatCard, StatusIndicator } from '../components/ui'
import { roleNames } from '../lib/navigation'
import { useData } from '../lib/useData'
import { ActivityTable } from './ActivityPage'

const lifecycle = ['total', 'active', 'suspended', 'archived']

export function ZoneDashboard() {
  const { data, error, reload } = useData('dashboard/')
  if (error) return <ErrorState description={error.message} action={<Button onClick={reload}>Reload dashboard</Button>} />
  if (!data) return <Skeleton label="Loading Zone statistics…" />
  return <div className="stack">
    <div className="event-metrics">
      <StatCard title="Active Clusters" value={data.clusters.active} icon={Network} />
      <StatCard title="Active Units" value={data.units.active} icon={Building2}
        detail={data.blocked_active_units > 0 ? `${data.blocked_active_units} blocked by a parent Cluster` : undefined} />
    </div>
    <div className="dashboard-grid">
      {[['clusters', 'Clusters', Network], ['units', 'Units', Building2]].map(([kind, title, Icon]) => (
        <Card className="stack" key={kind}>
          <SectionHeader title={title} actions={<span className="symbol"><Icon aria-hidden="true" /></span>} />
          <dl className="status-metrics">{lifecycle.map((status) => <div key={status}><dt>{status}</dt><dd>{data[kind][status]}</dd></div>)}</dl>
          {kind === 'units' && <p className="muted">{data.blocked_active_units} active Units blocked by their parent Cluster.</p>}
          <div className="actions"><Button to={kind === 'clusters' ? '/organizations' : '/organizations?section=units'} tone="secondary">View {title}</Button><Button to={`/${kind}/new`} icon={Plus}>Create {title.slice(0, -1)}</Button></div>
        </Card>
      ))}
    </div>
    <DashboardPerformance zone performance={data.performance} />
    <DashboardAnnouncements rows={data.announcements} />
    <Card className="stack">
      <SectionHeader title="Accounts by role" actions={<Button to="/organizations?section=accounts" tone="secondary">Manage accounts</Button>} />
      <div className="role-metrics">{Object.entries(roleNames).map(([role, label]) => <section key={role}>
        <h3>{label}</h3><dl className="status-metrics">
          {['total', 'active', 'suspended'].map((status) => <div key={status}><dt>{status}</dt><dd>{data.accounts[role]?.[status] ?? 0}</dd></div>)}
        </dl>
      </section>)}</div>
    </Card>
    <Card className="stack">
      <SectionHeader title="Unit distribution by Cluster" description="Up to 10 Clusters, ordered by the number of Units." />
      {data.distribution.length ? <DataTable label="Unit distribution" rows={data.distribution} columns={[
        { key: 'name', label: 'Cluster', rowHeader: true, render: (item) => <Button to={`/clusters/${item.id}`} tone="quiet">{item.name}</Button> },
        { key: 'status', label: 'Status', render: (item) => <StatusIndicator status={item.status} /> },
        { key: 'unit_count', label: 'Total Units' }, { key: 'accessible_units', label: 'Active with access' },
      ]} /> : <EmptyState title="No Clusters yet" />}
    </Card>
    <Card className="stack">
      <SectionHeader title="Recent administrative activity" actions={<Button to="/activity" tone="secondary">View activity log</Button>} />
      {data.activity.length ? <ActivityTable rows={data.activity} /> : <p className="muted">No administrative activity yet.</p>}
    </Card>
  </div>
}

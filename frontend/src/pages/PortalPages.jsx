import { ArrowRight, CalendarDays, ClipboardList, MapPinOff, Settings } from 'lucide-react'
import { Button, Card, EmptyState, PageHeader, SectionHeader } from '../components/ui'
import { useAuth } from '../lib/auth'
import { Navigate } from 'react-router'
import { SessionStatus } from './AuthPages'
import { lazy } from 'react'
import { profileName } from '../lib/navigation'

const ZoneDashboard = lazy(() => import('./ZoneDashboard').then((module) => ({ default: module.ZoneDashboard })))
const OrganizationDashboard = lazy(() => import('./OrganizationDashboard').then((module) => ({ default: module.OrganizationDashboard })))

export function HomePage() {
  const { user, loading, error, restore } = useAuth()
  if (loading || error) return <SessionStatus {...{ loading, error, restore }} />
  return <Navigate replace to={user ? user.must_change_password ? '/account/password' : '/dashboard' : '/login'} />
}

export function DashboardPage() {
  const { user } = useAuth()
  if (user.role !== "zone") return <OrganizationDashboard user={user} />
  return (
    <section className="stack">
      <PageHeader title="Zone dashboard" actions={<><Button to="/activities" tone="secondary" icon={ClipboardList}>Review activity</Button><Button to="/events/new" icon={CalendarDays}>Create event</Button></>} description={`Welcome, ${profileName(user)}.`} />
      <ZoneDashboard />
      <Card className="stack">
        <SectionHeader title="Zone administration" />
        <div className="actions">
          <Button to="/settings?section=account" tone="secondary" icon={Settings}>Account settings</Button>
          {user.is_staff && <Button href="/admin/" tone="secondary" icon={ArrowRight}>Django admin</Button>}
        </div>
      </Card>
    </section>
  )
}

export function NotFoundPage() {
  return <EmptyState title="Page not found" description="Check the address or return to the portal home."
    icon={MapPinOff} action={<Button to="/">Back to home</Button>} />
}

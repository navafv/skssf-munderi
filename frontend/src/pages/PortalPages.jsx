import { ArrowRight, Building2, MapPinOff, Settings } from 'lucide-react'
import { Button, Card, EmptyState, PageHeader, SectionHeader } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { lazy } from 'react'
import { profileName } from '../lib/navigation'

const ZoneDashboard = lazy(() => import('./ZoneDashboard').then((module) => ({ default: module.ZoneDashboard })))
const OrganizationDashboard = lazy(() => import('./OrganizationDashboard').then((module) => ({ default: module.OrganizationDashboard })))

export function HomePage() {
  const { user } = useAuth()
  const { portal_title, portal_description } = useBranding()
  return (
    <section className="hero">
      <div>
        <span className="hero-mark"><Building2 aria-hidden="true" /></span>
        <h1>{portal_title}</h1>
        {portal_description && <p>{portal_description}</p>}
        <Button to={user ? '/dashboard' : '/login'} icon={ArrowRight}>{user ? 'Open dashboard' : 'Sign in'}</Button>
      </div>
      <div className="hero-art" aria-hidden="true"><span /><span /><span /></div>
    </section>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  if (user.role !== "zone") return <OrganizationDashboard user={user} />
  return (
    <section className="stack">
      <PageHeader title="Dashboard" description={`Welcome, ${profileName(user)}.`} />
      <ZoneDashboard />
      <Card className="stack">
        <SectionHeader title="Zone administration" />
        <div className="actions">
          <Button to="/account" tone="secondary" icon={Settings}>Account settings</Button>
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

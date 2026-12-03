import { ArrowRight, Building2, MapPinOff, Settings, ShieldCheck } from 'lucide-react'
import { Button, Card, EmptyState, PageHeader, SectionHeader, StatCard } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { ZoneDashboard } from './ZoneDashboard'
import { profileName, roleNames } from '../lib/navigation'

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
  return (
    <section className="stack">
      <PageHeader title="Dashboard" description={`Welcome, ${profileName(user)}.`} />
      {user.role === "zone" && <ZoneDashboard />}
      {user.role !== "zone" && <div className="dashboard-grid">
        <StatCard icon={Building2} title="Organization" value={user.organization.name} detail={user.organization.code} />
        <StatCard icon={ShieldCheck} title="Account role" value={roleNames[user.role]} />
      </div>}
      <Card className="stack">
        <SectionHeader title={user.role === 'zone' ? 'Zone administration' : 'Your workspace'} />
        <div className="actions">
          {user.role !== "zone" && <Button to="/organization" icon={Building2}>View organization profile</Button>}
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

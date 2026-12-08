import { MapPinOff } from 'lucide-react'
import { Button, EmptyState } from '../components/ui'
import { useAuth } from '../lib/auth'
import { Navigate } from 'react-router'
import { SessionStatus } from './AuthPages'
import { lazy } from 'react'

const ZoneDashboard = lazy(() => import('./ZoneDashboard').then((module) => ({ default: module.ZoneDashboard })))
const OrganizationDashboard = lazy(() => import('./OrganizationDashboard').then((module) => ({ default: module.OrganizationDashboard })))

export function HomePage() {
  const { user, loading, error, restore } = useAuth()
  if (loading || error) return <SessionStatus {...{ loading, error, restore }} />
  return <Navigate replace to={user ? user.must_change_password ? '/account/password' : '/dashboard' : '/login'} />
}

export function DashboardPage() {
  const { user } = useAuth()
  return user.role === 'zone' ? <ZoneDashboard user={user} /> : <OrganizationDashboard />
}

export function NotFoundPage() {
  return <EmptyState title="Page not found" description="Check the address or return to the portal home."
    icon={MapPinOff} action={<Button to="/">Back to home</Button>} />
}

import { ArrowRight, LayoutDashboard, MapPinOff } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../lib/auth'

export function HomePage() {
  const { user } = useAuth()
  return (
    <section className="hero">
      <div className="max-w-2xl">
        <h1>Munderi Zone Management Portal</h1>
        <p className="page-copy">A shared workspace for SKSSF Zone, Cluster and Unit teams.</p>
        <Link className="button" to={user ? '/dashboard' : '/login'}>
          {user ? 'Open dashboard' : 'Sign in'} <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}

function MessagePage({ icon: Icon, title, children }) {
  return (
    <section className="message-panel">
      <span className="brand-mark"><Icon size={21} aria-hidden="true" /></span>
      <h1>{title}</h1>
      {children}
    </section>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  return (
    <MessagePage icon={LayoutDashboard} title="Dashboard">
      <p className="page-copy">{user.organization.name} · <span className="capitalize">{user.role}</span></p>
      {user.is_staff && <a className="button" href="/admin/">Django admin</a>}
    </MessagePage>
  )
}

export function NotFoundPage() {
  return (
    <MessagePage icon={MapPinOff} title="Page not found">
      <p className="page-copy">This address doesn’t match a page in the portal.</p>
      <Link className="button" to="/">Back to home</Link>
    </MessagePage>
  )
}

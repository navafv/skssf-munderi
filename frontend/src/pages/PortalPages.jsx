import { ArrowRight, LayoutDashboard, LogIn, MapPinOff } from 'lucide-react'
import { Link } from 'react-router'

export function HomePage() {
  return (
    <section className="hero">
      <div className="max-w-2xl">
        <h1>Munderi Zone Management Portal</h1>
        <p className="page-copy">A shared workspace for SKSSF Zone, Cluster and Unit teams.</p>
        <Link className="button" to="/login">
          Sign in <ArrowRight size={18} aria-hidden="true" />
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

export function LoginPage() {
  return (
    <MessagePage icon={LogIn} title="Sign in">
      <p className="page-copy">Account sign-in will be available in a later release.</p>
    </MessagePage>
  )
}

export function DashboardPage() {
  return (
    <MessagePage icon={LayoutDashboard} title="Dashboard">
      <p className="page-copy">Your workspace will appear here once account access is available.</p>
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

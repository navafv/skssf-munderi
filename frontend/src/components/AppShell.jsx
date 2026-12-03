import { Network } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { useAuth } from '../lib/auth'

export function AppShell() {
  const { user, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function logout() {
    setBusy(true)
    setError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="border-b border-line bg-surface">
        <div className="shell flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4">
          <Link className="brand inline-flex items-center gap-3" to="/">
            <span className="brand-mark"><Network size={20} aria-hidden="true" /></span>
            <span className="font-semibold">SKSSF Munderi Zone</span>
          </Link>
          <nav aria-label="Main navigation" className="flex flex-wrap gap-1">
            <NavLink className="nav-link" to="/" end>Home</NavLink>
            {!loading && !user && <NavLink className="nav-link" to="/login">Sign in</NavLink>}
            {user?.must_change_password && (
              <NavLink className="nav-link" to="/account/password">Change password</NavLink>
            )}
            {user && !user.must_change_password && (
              <>
                <NavLink className="nav-link" to="/dashboard">Dashboard</NavLink>
                {user.role === 'zone' && <NavLink className="nav-link" to="/accounts">Accounts</NavLink>}
                <NavLink className="nav-link" to="/account">Settings</NavLink>
              </>
            )}
            {user && <button className="nav-link" onClick={logout} disabled={busy}>Sign out</button>}
          </nav>
          {error && <p className="form-alert w-full" role="alert">{error}</p>}
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="shell flex-1 py-10 sm:py-16">
        <Outlet />
      </main>
      <footer className="border-t border-line">
        <div className="shell py-5 text-sm text-muted">SKSSF Munderi Zone Management Portal</div>
      </footer>
    </div>
  )
}

import { useState } from 'react'
import { Link, Navigate, Outlet, useSearchParams } from 'react-router'
import { Field, FormError } from '../components/AuthForm'
import { useAuth } from '../lib/auth'

export function ProtectedRoute({ allowTemporary = false, zoneOnly = false }) {
  const { user, loading, error, restore } = useAuth()
  if (loading) return <p role="status">Checking your session…</p>
  if (error) return (
    <section className="message-panel">
      <p role="alert">{error}</p>
      <button className="button" onClick={() => restore()}>Try again</button>
    </section>
  )
  if (!user) return <Navigate to="/login" replace />
  if (user.must_change_password && !allowTemporary) return <Navigate to="/account/password" replace />
  if (zoneOnly && user.role !== 'zone') return (
    <section className="message-panel">
      <h1>Access denied</h1>
      <p className="page-copy">This page is available to Zone accounts.</p>
      <Link className="button" to="/dashboard">Back to dashboard</Link>
    </section>
  )
  return <Outlet />
}

export function LoginPage() {
  const { user, loading, expired, signIn } = useAuth()
  const [query] = useSearchParams()
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const credentials = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError(null)
    try {
      await signIn(credentials)
    } catch (failure) {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p role="status">Checking your session…</p>
  if (user?.must_change_password) return <Navigate to="/account/password" replace />
  if (user) {
    if (query.get('admin') && user.is_staff) {
      return (
        <section className="message-panel">
          <h1>Django administration</h1>
          <a className="button" href="/admin/">Continue to Django admin</a>
        </section>
      )
    }
    return <Navigate to="/dashboard" replace />
  }

  return (
    <section className="message-panel w-full">
      <h1>Sign in</h1>
      {expired && <p className="page-copy" role="status">Your session expired. Sign in to continue.</p>}
      <form className="mt-6 grid max-w-sm gap-4" onSubmit={submit}>
        <FormError error={error} />
        <Field label="Username" name="username" autoComplete="username" maxLength={150} required />
        <Field label="Password" name="password" autoComplete="current-password" type="password" maxLength={1024} required />
        <button className="button justify-self-start mt-0" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </section>
  )
}

export function AccountSettingsPage() {
  const { user } = useAuth()
  return (
    <section className="message-panel">
      <h1>Account settings</h1>
      <dl className="mt-5 grid gap-3">
        <div><dt className="text-sm text-muted">Username</dt><dd>{user.username}</dd></div>
        <div><dt className="text-sm text-muted">Email</dt><dd>{user.email || 'Unspecified'}</dd></div>
        <div><dt className="text-sm text-muted">Organization</dt><dd>{user.organization.name}</dd></div>
      </dl>
      <Link className="button" to="/account/password">Change password</Link>
    </section>
  )
}

export function PasswordPage() {
  const { user, changePassword } = useAuth()
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { current_password, new_password, confirmation } = Object.fromEntries(new FormData(form))
    setError(null)
    setDone(false)
    if (new_password !== confirmation) {
      setError(new Error('The new passwords do not match.'))
      return
    }
    setBusy(true)
    try {
      await changePassword({ current_password, new_password })
      form.reset()
      setDone(true)
    } catch (failure) {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="message-panel">
      <h1>Change password</h1>
      {user.must_change_password && <p className="page-copy">Replace your temporary password to open the portal.</p>}
      {done && <p className="page-copy" role="status">Password changed. <Link className="underline" to="/dashboard">Open dashboard</Link></p>}
      <form className="mt-6 grid max-w-sm gap-4" onSubmit={submit}>
        <FormError error={error} />
        <Field label="Current password" name="current_password" type="password" autoComplete="current-password" maxLength={1024} required />
        <Field label="New password" name="new_password" type="password" autoComplete="new-password" maxLength={1024} required />
        <Field label="Confirm new password" name="confirmation" type="password" autoComplete="new-password" maxLength={1024} required />
        <button className="button justify-self-start mt-0" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </section>
  )
}

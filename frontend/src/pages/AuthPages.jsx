import { ArrowRight, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Navigate, Outlet, useSearchParams } from 'react-router'
import { fieldError, FormError } from '../components/AuthForm'
import { AccessDenied, Alert, Avatar, Button, Card, ErrorState, Grid, Input, NetworkError, PageHeader, PasswordInput, SectionDivider, SectionHeader, SessionExpired, Skeleton, TextLink } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { profileName, roleNames } from '../lib/navigation'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

export function ProtectedRoute({ allowTemporary = false, zoneOnly = false, organizationOnly = false }) {
  const { user, loading, error, restore } = useAuth()
  if (loading) return <Skeleton label="Checking your session…" />
  if (error && !navigator.onLine) return <NetworkError retry={() => restore()} />
  if (error) return <ErrorState description={error} action={<Button onClick={() => restore()}>Try again</Button>} />
  if (!user) return <Navigate to="/login" replace />
  if (user.must_change_password && !allowTemporary) return <Navigate to="/account/password" replace />
  if (zoneOnly && user.role !== 'zone') return <AccessDenied />
  if (organizationOnly && !['cluster', 'unit'].includes(user.role)) return <AccessDenied description="This workspace is available to Cluster and Unit accounts." />
  return <Outlet />
}

export function LoginPage() {
  const { user, loading, expired, signIn } = useAuth()
  const [query] = useSearchParams()
  const { name } = useBranding()
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()

  function onSubmit(event) {
    event.preventDefault()
    const credentials = Object.fromEntries(new FormData(event.currentTarget))
    submit(async () => {
      setError(null)
      try { await signIn(credentials) } catch (failure) { setError(failure) }
    })
  }

  if (loading) return <Skeleton label="Checking your session…" />
  if (user?.must_change_password) return <Navigate to="/account/password" replace />
  if (user) {
    if (query.get('admin') && user.is_staff) return <Card className="auth-card">
      <PageHeader title="Django administration" />
      <Button href="/admin/" icon={ArrowRight}>Continue to Django admin</Button>
    </Card>
    return <Navigate to="/dashboard" replace />
  }

  return (
    <Grid className="auth-layout">
      <Card className="auth-card">
        <span className="symbol"><LockKeyhole aria-hidden="true" /></span>
        <PageHeader title="Sign in" description="Use the credentials issued by your Zone administrator." />
        {expired && <SessionExpired />}
        <form className="form-stack" onSubmit={onSubmit}>
          <FormError error={error} />
          <Input label="Username" name="username" autoComplete="username" maxLength={150} error={fieldError(error, 'username')} disabled={busy} required />
          <PasswordInput label="Password" name="password" autoComplete="current-password" maxLength={1024} error={fieldError(error, 'password')} disabled={busy} required />
          <Button type="submit" busy={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        </form>
      </Card>
      <aside className="auth-side"><span className="symbol"><ShieldCheck aria-hidden="true" /></span><h2>{name}</h2><p>Zone, Cluster and Unit workspace</p></aside>
    </Grid>
  )
}

export function AccountSettingsPage() {
  const { user } = useAuth()
  return (
    <section className="stack">
      <PageHeader title="Account settings" />
      <Card className="stack">
        <SectionHeader title="Profile" actions={<small className="muted">{roleNames[user.role]}</small>} />
        <div className="profile-card"><Avatar name={profileName(user)} /><div><strong>{profileName(user)}</strong><p className="muted">{user.organization.name}</p></div></div>
        <SectionDivider />
        <dl className="detail-grid">
          <div><dt>Username</dt><dd>{user.username}</dd></div>
          <div><dt>Email</dt><dd>{user.email || 'Unspecified'}</dd></div>
          <div><dt>Organization</dt><dd>{user.organization.name}</dd></div>
        </dl>
      </Card>
      <Card>
        <SectionHeader title="Security" actions={<Button to="/account/password" tone="secondary" icon={KeyRound}>Change password</Button>} />
      </Card>
    </section>
  )
}

export function PasswordPage() {
  const { user, changePassword } = useAuth()
  const [error, setError] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [done, setDone] = useState(false)
  const { busy, submit } = useSubmission()
  const { dialog } = useUnsaved(dirty)

  function onSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { current_password, new_password, confirmation } = Object.fromEntries(new FormData(form))
    setError(null)
    setDone(false)
    if (new_password !== confirmation) {
      setError(new Error('The new passwords do not match.'))
      return
    }
    submit(async () => {
      try {
        await changePassword({ current_password, new_password })
        form.reset()
        setDirty(false)
        setDone(true)
      } catch (failure) { setError(failure) }
    })
  }

  return (
    <section className="stack">
      <PageHeader title="Change password" />
      <Card className="auth-card">
        {user.must_change_password && <Alert tone="warning">Replace your temporary password to open the portal.</Alert>}
        {done && <Alert tone="success">Password changed. <TextLink to="/dashboard">Open dashboard</TextLink></Alert>}
        <form className="form-stack" onSubmit={onSubmit}
          onChange={(event) => setDirty(Array.from(new FormData(event.currentTarget).values()).some(Boolean))}>
          <FormError error={error} />
          <PasswordInput label="Current password" name="current_password" autoComplete="current-password" maxLength={1024}
            error={fieldError(error, 'current_password')} disabled={busy} required />
          <PasswordInput label="New password" name="new_password" autoComplete="new-password" maxLength={1024}
            error={fieldError(error, 'new_password')} disabled={busy} required />
          <PasswordInput label="Confirm new password" name="confirmation" autoComplete="new-password" maxLength={1024} disabled={busy} required />
          <Button type="submit" icon={KeyRound} busy={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
        </form>
      </Card>
      {dialog}
    </section>
  )
}

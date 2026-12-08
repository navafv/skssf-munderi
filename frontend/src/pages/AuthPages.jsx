import { ArrowRight, Eye, EyeOff, KeyRound, LogOut } from 'lucide-react'
import { useState } from 'react'
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { fieldError, FormError } from '../components/AuthForm'
import { AccessDenied, Alert, Avatar, Button, Card, ErrorState, FormField, IconButton, Input, NetworkError, PageContainer, PageHeader, SectionHeader, SessionExpired, Skeleton, TextLink } from '../components/ui'
import { useAuth } from '../lib/auth'
import { resumeWorkspace } from '../lib/routeAccess'
import { profileName, roleNames } from '../lib/navigation'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

export function ProtectedRoute({ allowTemporary = false, zoneOnly = false, organizationOnly = false }) {
  const { user, loading, error, restore } = useAuth()
  const { pathname, search, hash } = useLocation()
  const state = { returnTo: { pathname, search, hash } }
  if (loading || error) return <SessionStatus {...{ loading, error, restore }} />
  if (!user) return <Navigate to="/login" state={state} replace />
  if (user.must_change_password && !allowTemporary) return <Navigate to="/account/password" state={state} replace />
  if (zoneOnly && user.role !== 'zone') return <AccessDenied />
  if (organizationOnly && !['cluster', 'unit'].includes(user.role)) return <AccessDenied description="This workspace is available to Cluster and Unit accounts." />
  return <Outlet />
}

export function SessionStatus({ loading, error, restore }) {
  if (loading) return <Skeleton label="Checking your session…" />
  return navigator.onLine ? <ErrorState title="Unable to check your session" description={error} retry={() => restore()} />
    : <NetworkError retry={() => restore()} />
}

function PasswordEntry({ label, error, required = true, disabled, ...props }) {
  const [visible, setVisible] = useState(false)
  return <FormField {...{ label, error, required }}>{(attributes) => <div className="password-control">
    <input {...props} {...attributes} className="input" type={visible ? 'text' : 'password'} {...{ required, disabled }} />
    <IconButton label={`Show ${label.toLowerCase()}`} icon={visible ? EyeOff : Eye} aria-pressed={visible}
      disabled={disabled} onClick={() => setVisible((value) => !value)} />
  </div>}</FormField>
}

export function LoginPage() {
  const { user, loading, error: sessionError, expired, signIn, restore } = useAuth()
  const [query] = useSearchParams()
  const { state } = useLocation()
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

  if (loading || sessionError) return <SessionStatus loading={loading} error={sessionError} restore={restore} />
  if (user?.must_change_password) return <Navigate to="/account/password" state={state} replace />
  if (user) {
    if (query.get('admin') && user.is_staff) return <Card className="auth-form">
      <PageHeader title="Django administration" />
      <Button href="/admin/" icon={ArrowRight}>Continue to Django admin</Button>
    </Card>
    return <Navigate to={resumeWorkspace(state)} replace />
  }

  return <Card className="auth-form">
    <PageHeader title="Sign in" description="Use the account issued by your Zone administrator." />
    {expired && <SessionExpired />}
    <form className="form-stack" onSubmit={onSubmit}>
      <FormError error={error} />
      <Input label="Username" name="username" autoComplete="username" maxLength={150} error={fieldError(error, 'username')} disabled={busy} required />
      <PasswordEntry label="Password" name="password" autoComplete="current-password" maxLength={1024}
        error={fieldError(error, 'password')} disabled={busy} />
      <Button type="submit" busy={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  </Card>
}

export function AccountSettingsPage({ embedded = false }) {
  const { user, signOut } = useAuth()
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()
  function logout() {
    submit(async () => {
      setError(null)
      try { await signOut() } catch (failure) { setError(failure) }
    })
  }
  return <section className="stack">
    {!embedded && <PageHeader title="Account and security" />}
    <Card className="stack">
      <div className="profile-card"><Avatar name={profileName(user)} /><div><strong>{profileName(user)}</strong>
        <p className="muted">{roleNames[user.role]}</p></div></div>
      <dl className="detail-grid">
        <div><dt>Username</dt><dd>{user.username}</dd></div>
        {user.email && <div><dt>Email</dt><dd>{user.email}</dd></div>}
        <div><dt>Organization</dt><dd>{user.organization.name}</dd></div>
      </dl>
    </Card>
    <section className="stack compact-stack">
      <SectionHeader title="Security" />
      <FormError {...{ error }} />
      <div className="actions">
        <Button to="/account/password" tone="secondary" icon={KeyRound} disabled={busy}>Change password</Button>
        <Button tone="outline" icon={LogOut} busy={busy} onClick={logout}>Sign out</Button>
      </div>
    </section>
  </section>
}

export function PasswordPage() {
  const { user, changePassword } = useAuth()
  const { state } = useLocation()
  const [temporary] = useState(user.must_change_password)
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
    <PageContainer as="section" width="narrow">
      <Card className="auth-form">
        <PageHeader title={temporary && !done ? 'Replace temporary password' : 'Change password'}
          description={temporary && !done ? 'Choose a new password to open your workspace.' : undefined}
          actions={!temporary && <TextLink to="/settings?section=account">My account</TextLink>} />
        {done && <Alert tone="success">Password changed. <TextLink to={resumeWorkspace(state)}>Continue to workspace</TextLink></Alert>}
        <form className="form-stack" onSubmit={onSubmit}
          onChange={(event) => setDirty(Array.from(new FormData(event.currentTarget).values()).some(Boolean))}>
          <FormError error={error} />
          <PasswordEntry label="Current password" name="current_password" autoComplete="current-password" maxLength={1024}
            error={fieldError(error, 'current_password')} disabled={busy} required />
          <PasswordEntry label="New password" name="new_password" autoComplete="new-password" maxLength={1024}
            error={fieldError(error, 'new_password')} disabled={busy} required />
          <PasswordEntry label="Confirm new password" name="confirmation" autoComplete="new-password" maxLength={1024} disabled={busy} required />
          <Button type="submit" icon={KeyRound} busy={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
        </form>
      </Card>
      {dialog}
    </PageContainer>
  )
}

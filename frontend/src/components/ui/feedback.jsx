import { AlertCircle, Ban, CircleCheck, Inbox, LoaderCircle, TriangleAlert, WifiOff } from 'lucide-react'
import { Button } from './actions'
import { Card } from './layout'

const alertIcons = { danger: AlertCircle, warning: TriangleAlert, success: CircleCheck, info: AlertCircle }

export function Alert({ tone = 'info', children, action, role }) {
  const Icon = alertIcons[tone] ?? AlertCircle
  return <div className={`alert alert--${tone}`} role={role ?? (tone === 'danger' ? 'alert' : 'status')}>
    <Icon aria-hidden="true" /><div>{children}</div>{action}</div>
}

export function Loading({ label = 'Loading…' }) {
  return <span className="loading" role="status"><LoaderCircle className="spin" aria-hidden="true" />{label}</span>
}

export function Skeleton({ lines = 3, label = 'Loading…' }) {
  return <div className="skeleton" role="status"><span className="sr-only">{label}</span>
    {Array.from({ length: lines }, (_, index) => <span key={index} aria-hidden="true" />)}</div>
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return <Card variant="state" className="state"><Icon className="state-icon" aria-hidden="true" />
    <h2>{title}</h2>{description && <p>{description}</p>}{action}</Card>
}

export function ErrorState({ title = 'Something went wrong', description, action, retry }) {
  return <EmptyState title={title} description={description} icon={AlertCircle}
    action={action || (retry && <Button tone="secondary" onClick={retry}>Try again</Button>)} />
}

export function NetworkError({ description = 'Reconnect to the internet and try again.', retry }) {
  return <EmptyState title="Connection unavailable" description={description} icon={WifiOff}
    action={retry && <Button tone="secondary" onClick={retry}>Try again</Button>} />
}

export function AccessDenied({ description = 'This workspace is available to Zone accounts.' }) {
  return <EmptyState title="Access denied" description={description} icon={Ban}
    action={<Button to="/dashboard" tone="secondary">Back to dashboard</Button>} />
}

export function SessionExpired() {
  return <Alert>Your session expired. Sign in to continue.</Alert>
}

export function UploadProgress({ label = 'File upload progress', value, children }) {
  return <div className="upload-progress">
    {children && <p>{children}</p>}
    <span className="sr-only" role="status">{value === 100 ? 'File sent. Waiting for verification.' : 'Uploading file.'}</span>
    <progress max={100} value={value ?? undefined} aria-label={label} />
  </div>
}

import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { Dropdown } from '../components/overlays'
import { Badge, Button, Card, Checkbox, EmptyState, FilterBar, Input, PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton } from '../components/ui'
import { apiRequest, subscribeRead } from '../lib/api'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useAuth } from '../lib/auth'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const root = 'office/notifications/'
const refresh = 'portal:notifications'
const groups = ['event', 'activity', 'review', 'points', 'announcement', 'committee', 'reminder']

function useRead(onSaved) {
  const navigate = useNavigate()
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()
  function read(item, open) {
    return submit(async () => {
      setError(null)
      try {
        const data = await apiRequest(root + (item ? item.id + '/read/' : 'read-all/'), { method: 'POST', body: { open } })
        window.dispatchEvent(new Event(refresh))
        onSaved?.()
        const destination = typeof data.destination === 'string' &&
          /^\/(events|assigned-events|activities|my-activities|points|my-points|announcements|committees)(?:[/?]|$)/u.test(data.destination)
        if (destination) navigate(data.destination)
        else if (open) setError(new Error('The related record is no longer available.'))
        return !open || destination
      } catch (failure) {
        if (item && failure.status === 404) {
          window.dispatchEvent(new Event(refresh))
          onSaved?.()
          setError(new Error('This notification is no longer available.'))
        } else if (failure.name !== 'AbortError') setError(failure)
        return false
      }
    })
  }
  return { busy, error, read }
}

export function NotificationBell() {
  const [data, setData] = useState(null)
  const [failure, setFailure] = useState(null)
  const [retry, setRetry] = useState(0)
  const { timezone } = useBranding()
  const action = useRead()
  useEffect(() => {
    let pending
    let needsRefresh = false
    function cancel() { pending?.release(); pending = null }
    function load() {
      if (document.hidden || !navigator.onLine) {
        cancel()
        return
      }
      if (pending) return
      const request = subscribeRead(root + 'badge/')
      pending = request
      request.promise.then((response) => {
        if (pending !== request) return
        setData(response); setFailure(null)
      }, (error) => {
        if (pending === request && error.name !== 'AbortError') setFailure(error)
      }).finally(() => {
        if (pending !== request) return
        cancel()
        if (needsRefresh) {
          needsRefresh = false
          load()
        }
      })
    }
    function refreshBadge() {
      if (pending) needsRefresh = true
      else load()
    }
    load()
    const poll = window.setInterval(load, 60000)
    document.addEventListener('visibilitychange', load)
    window.addEventListener(refresh, refreshBadge)
    window.addEventListener('online', load)
    window.addEventListener('offline', load)
    return () => {
      cancel()
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener(refresh, refreshBadge)
      window.removeEventListener('online', load)
      window.removeEventListener('offline', load)
    }
  }, [retry])
  return <Dropdown label={data && !failure ? `Notifications, ${data.unread} unread` : 'Notifications'}
    trigger={<><Bell aria-hidden="true" />{!failure && data?.unread > 0 && <Badge tone="info">{data.unread}</Badge>}</>}>
    {(close) => <div className="notice-menu">
      <SectionHeader title="Notifications" />
      <FormError error={action.error || failure} />
      {failure && <Button tone="quiet" onClick={() => { setFailure(null); setRetry((value) => value + 1) }}>Retry notifications</Button>}
      {!data && !failure && <p role="status" className="muted">Checking for notifications…</p>}
      {data?.recent.length === 0 && <p className="muted">No recent notifications.</p>}
      {data?.recent.map((item) => <button key={item.id} className="menu-item notice-item" type="button" disabled={action.busy}
        onClick={async () => { if (await action.read(item, Boolean(item.resource))) close() }}>
        <span><strong>{item.title}</strong><br /><time dateTime={item.created_at}>{formatActivityTime(item.created_at, timezone)}</time></span>
        {!item.read_at && <Badge tone="info">Unread</Badge>}
      </button>)}
      <Button to="/notifications" tone="quiet" onClick={close}>View all notifications</Button>
    </div>}
  </Dropdown>
}

export function NotificationsPage() {
  const [query, setQuery] = useState({ page: 1 })
  const { user } = useAuth()
  const { timezone } = useBranding()
  const { data, error, reload } = useData(root + '?' + new URLSearchParams(query))
  const action = useRead(() => query.page === 1 ? reload() : setQuery({ ...query, page: 1 }))
  return <section className="stack">
    <PageHeader title="Notifications" actions={<>
      {user.role === 'zone' && <Button to="/notifications/reminders" tone="secondary">Reminder settings</Button>}
      <Button tone="secondary" disabled={action.busy} onClick={() => action.read(null, false)}>Mark all as read</Button>
    </>} />
    <FilterBar onSubmit={(event) => { event.preventDefault(); setQuery({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 }) }}>
      <SearchField name="search" label="Search notifications" maxLength={150} />
      <Select name="state" label="Read status"><option value="">All</option><option value="unread">Unread</option><option value="read">Read</option></Select>
      <Select name="category" label="Category"><option value="">All categories</option>{groups.map((key) => <option key={key} value={key}>{key}</option>)}</Select>
      <Button type="submit">Apply filters</Button>
    </FilterBar>
    <FormError error={action.error} />
    {error && <EventError {...{ error }} retry={reload} />}
    {!data && !error && <Skeleton label="Loading notifications…" />}
    {data?.count === 0 && <EmptyState title="No matching notifications" />}
    {data?.results.map((item) => <Card key={item.id} className="stack">
      <SectionHeader title={item.title} description={formatActivityTime(item.created_at, timezone)}
        actions={<><Badge tone={item.read_at ? 'neutral' : 'info'}>{item.read_at ? 'Read' : 'Unread'}</Badge>
          {item.priority !== 'normal' && <Badge tone="warning">{item.priority}</Badge>}</>} />
      <p>{item.message}</p>
      <div className="actions">{item.resource && <Button tone="secondary" disabled={action.busy} onClick={() => action.read(item, true)}>Open related record</Button>}
        {!item.read_at && <Button tone="quiet" disabled={action.busy} onClick={() => action.read(item, false)}>Mark as read</Button>}</div>
    </Card>)}
    {data?.count > 0 && <Pagination {...data} page={query.page} onChange={(page) => setQuery({ ...query, page })} />}
  </section>
}

export function RemindersPage() {
  const result = useData('office/reminders/')
  if (result.error) return <EventError error={result.error} retry={result.reload} />
  if (!result.data) return <Skeleton label="Loading reminder rules…" />
  return <ReminderForm item={result.data} />
}

function ReminderForm({ item }) {
  const initial = (rules) => Object.fromEntries(Object.entries(rules).map(([key, value]) =>
    [key, { enabled: value.enabled, offsets: value.offsets.join(', ') }]))
  const [baseline, setBaseline] = useState(() => initial(item.rules))
  const [form, setForm] = useState(baseline)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(null)
  const { submit, busy } = useSubmission()
  const dirty = JSON.stringify(baseline) !== JSON.stringify(form)
  const guard = useUnsaved(dirty)
  function update(key, values) { setForm((current) => ({ ...current, [key]: { ...current[key], ...values } })) }
  return <section className="stack">
    <PageHeader title="Reminder settings" description="Enter days before each date. Use zero for the same day."
      actions={<Button to="/notifications" tone="secondary">Notifications</Button>} />
    <FormError error={error} />{message && <p role="status">{message}</p>}
    <form className="stack" onSubmit={(event) => {
      event.preventDefault()
      submit(async () => {
        setError(null)
        try {
          const body = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, { ...value,
            offsets: value.offsets.split(',').map((offset) => offset.trim()).filter(Boolean) }]))
          const saved = initial((await apiRequest('office/reminders/', { method: 'PUT', body })).rules)
          setBaseline(saved); setForm(saved); setMessage('Reminder rules saved.')
        } catch (failure) { setError(failure) }
      })
    }}>
      {Object.entries(form).map(([key, rule]) => <Card key={key} className="stack"><SectionHeader title={item.labels[key]} />
        <Checkbox label="Enabled" checked={rule.enabled} disabled={busy} onChange={(event) => update(key, { enabled: event.target.checked })} />
        <Input label="Days before" value={rule.offsets} disabled={busy} required onChange={(event) => update(key, { offsets: event.target.value })} />
      </Card>)}
      <div><Button type="submit" disabled={!dirty} busy={busy}>Save reminder rules</Button></div>
    </form>
    {guard.dialog}
  </section>
}

import { Bell, CalendarDays, ClipboardList, Clock, Megaphone, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { Dropdown } from '../components/overlays'
import { Button, EmptyState, FilterBar, LinkTabs, NotificationIndicator, OptionList, PageHeader, Pagination, SectionHeader, Select, Skeleton } from '../components/ui'
import { apiRequest, subscribeRead } from '../lib/api'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'

const root = 'notifications/'
const refresh = 'portal:notifications'
const groups = { event: 'Events', activity: 'Activities', review: 'Reviews', points: 'Points', announcement: 'Announcements', reminder: 'Reminders' }
const icons = { event: CalendarDays, activity: ClipboardList, review: ClipboardList, points: Trophy, announcement: Megaphone, reminder: Clock }
function NotificationState({ item }) {
  return !item.read_at && <small className="notice-unread">Unread</small>
}

function useRead() {
  const navigate = useNavigate()
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()
  function read(item, open) {
    return submit(async () => {
      setError(null)
      try {
        const data = await apiRequest(root + 'read/', { method: 'POST', body: item ? { id: item.id, open } : { all: true } })
        window.dispatchEvent(new Event(refresh))
        const destination = typeof data.destination === 'string' &&
          /^\/(events|assigned-events|activities|my-activities|points|my-points|announcements)(?:[/?]|$)/u.test(data.destination)
        if (destination) navigate(data.destination)
        else if (open) setError(new Error('The related record is no longer available.'))
        return !open || destination
      } catch (failure) {
        if (item && failure.status === 404) {
          window.dispatchEvent(new Event(refresh))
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
    trigger={<><Bell aria-hidden="true" />{!failure && <NotificationIndicator count={data?.unread ?? 0} />}</>}>
    {(close) => <div className="notice-menu">
      <SectionHeader title="Notifications" />
      <FormError error={action.error || failure} />
      {failure && <Button tone="quiet" onClick={() => { setFailure(null); setRetry((value) => value + 1) }}>Retry notifications</Button>}
      {!data && !failure && <p role="status" className="muted">Checking for notifications…</p>}
      {data?.recent.length === 0 && <p className="muted">No recent notifications.</p>}
      {data?.recent.map((item) => <button key={item.id} className="menu-item notice-item" type="button" disabled={action.busy}
        onClick={async () => { if (await action.read(item, Boolean(item.resource))) close() }}>
        <span><strong>{item.title}</strong><br /><time dateTime={item.created_at}>{formatActivityTime(item.created_at, timezone)}</time></span>
        <NotificationState {...{ item }} />
      </button>)}
      <Button to="/notifications" tone="quiet" onClick={close}>View all notifications</Button>
    </div>}
  </Dropdown>
}

function NotificationRecord({ item, action, timezone }) {
  const Icon = icons[item.category] || Bell
  return <li className="office-notice-row notification-record" data-unread={!item.read_at || undefined}>
    <Icon className="office-notice-icon" aria-hidden="true" />
    <div className="stack compact-stack">
      <h2>{item.title}</h2>
      <p className="preserve-lines">{item.message}</p>
      <div className="actions"><time className="muted" dateTime={item.created_at}>{formatActivityTime(item.created_at, timezone)}</time>
        <NotificationState {...{ item }} /></div>
      <div className="actions">
        {item.resource && <Button tone="outline" disabled={action.busy} onClick={() => action.read(item, true)}>Open related record</Button>}
        {!item.read_at && <Button tone="ghost" disabled={action.busy} onClick={() => action.read(item, false)}>Mark as read</Button>}
      </div>
    </div>
  </li>
}

export function NotificationsPage() {
  const { values, update, clear } = useDirectoryQuery({ page: 1, search: '', state: '', category: '' })
  const { timezone } = useBranding()
  const { data, error, reload, refreshing } = useData(root + '?' + new URLSearchParams(values),
    { delay: values.search.trim() ? 250 : 0, keepOnReload: true })
  const action = useRead()
  useEffect(() => {
    window.addEventListener(refresh, reload)
    return () => window.removeEventListener(refresh, reload)
  }, [reload])
  const filtered = values.state || values.search || values.category
  return <section className="stack office-workspace">
    <PageHeader title="Notifications" actions={<Button tone="outline" disabled={action.busy || refreshing}
      onClick={() => action.read(null, false)}>Mark all as read</Button>} />
    <LinkTabs label="Notification read state" current={values.state || 'all'} items={Object.entries({ all: 'All', unread: 'Unread', read: 'Read' }).map(([id, label]) =>
      ({ id, label, to: '/notifications?' + new URLSearchParams({ ...values, page: 1, state: id === 'all' ? '' : id }) }))} />
    <DirectorySearch label="Search notifications" placeholder="Title or message" value={values.search} onSearch={(search) => update({ search, page: 1 })} />
    <FilterBar label="Notification filters" mobileSheet collapsible activeFilters={values.category ? [{ key: 'category', label: 'Type', value: groups[values.category] }] : []}
      onClear={() => update({ category: '', page: 1 })} onSubmit={(event) => {
        event.preventDefault()
        update({ category: new FormData(event.currentTarget).get('category'), page: 1 })
      }}>
      <Select name="category" label="Notification type" defaultValue={values.category}><option value="">All types</option><OptionList entries={groups} /></Select>
      <Button type="submit">Apply filter</Button>
    </FilterBar>
    <FormError error={action.error} />
    {error && <EventError {...{ error }} retry={() => values.page === 1 ? reload() : update({ page: 1 })} />}
    {!data && !error && <Skeleton label="Loading notifications…" />}
    {data?.results.length === 0 && <EmptyState title={values.state === 'unread' && !values.search && !values.category ? 'No unread notifications'
      : filtered ? 'No matching notifications' : 'No notifications yet'}
      action={values.page > 1 ? <Button tone="outline" onClick={() => update({ page: 1 })}>Go to first page</Button>
        : filtered && <Button tone="outline" onClick={clear}>Clear filters</Button>} />}
    {data?.results.length > 0 && <ul className="notification-list" aria-label="Notifications" aria-busy={refreshing || undefined}>
      {data.results.map((item) => <NotificationRecord key={item.id} {...{ item, action, timezone }} />)}
    </ul>}
    {data?.count > 0 && <Pagination {...data} page={values.page} onChange={(page) => update({ page })} />}
  </section>
}

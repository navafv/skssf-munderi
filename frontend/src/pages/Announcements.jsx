import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { EventError, EventText, ReferenceCards } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { Badge, Button, Card, Checkbox, DataTable, EmptyState, FileUpload, FilterBar, ImagePreview, Input,
  PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton, Textarea } from '../components/ui'
import { apiRequest, apiUpload } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatActivityTime, useBranding } from '../lib/branding'
import { localDateTime } from '../lib/events'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { ReferenceFields } from './EventForm'

const path = 'office/announcements/'
const link = (id, suffix = '') => `/announcements/${id}${suffix}`

export function AnnouncementPage() {
  const zone = useAuth().user.role === 'zone'
  const [query, setQuery] = useState({ page: 1 })
  const result = useData(path + '?' + new URLSearchParams(query))
  return <section className="stack">
    <PageHeader title="Announcements" actions={zone && <Button to="/announcements/new">Create announcement</Button>} />
    <FilterBar onSubmit={(event) => {
      event.preventDefault(); setQuery({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 })
    }}>
      <SearchField label="Search announcements" name="search" maxLength={150} />
      {zone && <Select label="Status" name="status"><option value="">All statuses</option>
        {['draft', 'published', 'archived'].map((key) => <option key={key}>{key}</option>)}</Select>}
      <Button type="submit">Apply filters</Button>
    </FilterBar>
    <AnnouncementRows {...{ result, zone }} />
    {result.data?.count > 0 && <Pagination {...result.data} page={query.page} onChange={(page) => setQuery({ ...query, page })} />}
  </section>
}

function AnnouncementRows({ result, zone = false, compact = false }) {
  const { timezone } = useBranding()
  if (result.error) return <EventError error={result.error} retry={result.reload} />
  if (!result.data) return <Skeleton label="Loading announcements…" />
  const rows = compact ? result.data.results.slice(0, 3) : result.data.results
  if (!rows.length) return <EmptyState title="No announcements" />
  return <div className="stack">{rows.map((item) => <Card className="stack" key={item.id}>
    <SectionHeader title={item.title} description={item.visible_at ? formatActivityTime(item.visible_at, timezone) : null}
      actions={<>{item.featured && <Badge>Featured</Badge>}{item.priority !== 'normal' && <Badge tone="warning">{item.priority}</Badge>}
        {zone && <Badge>{item.status}</Badge>}</>} />
    <div><Button tone="secondary" to={link(item.id)}>Open announcement</Button></div>
  </Card>)}</div>
}

export function DashboardAnnouncements() {
  const result = useData(path + '?status=published')
  return <section className="stack">
    <SectionHeader title="Zone announcements" actions={<Button tone="quiet" to="/announcements">All announcements</Button>} />
    <AnnouncementRows {...{ result }} compact />
  </section>
}

export function AnnouncementDetailPage() {
  const { id } = useParams()
  return <AnnouncementDetail key={id} {...{ id }} />
}

function AnnouncementDetail({ id }) {
  const zone = useAuth().user.role === 'zone'
  const { timezone } = useBranding()
  const result = useData(path + id + '/')
  const [action, setAction] = useState('')
  const [showRecipients, setShowRecipients] = useState(false)
  const [page, setPage] = useState(1)
  const preview = useData(action === 'publish' ? path + id + '/publish/' : null)
  const recipients = useData(zone && showRecipients ? path + id + '/recipients/?page=' + page : null)
  const [failure, setFailure] = useState(null)
  const { busy, submit } = useSubmission()
  if (result.error) return <EventError error={result.error} retry={result.reload} />
  const row = result.data
  if (!row) return <Skeleton label="Loading announcement…" />
  function confirm() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(path + id + '/' + action + '/', { method: 'POST', body: action === 'publish' ? { token: preview.data.token } : {} })
        setAction('')
        result.reload()
      } catch (error) { setFailure(error) }
    })
  }
  const cover = row.assets.find((item) => item.kind === 'cover')
  return <section className="stack">
    <PageHeader title={row.title} description={row.visible_at ? formatActivityTime(row.visible_at, timezone) : 'Announcement draft'} actions={<>
      <Button to="/announcements" tone="secondary">All announcements</Button>
      {zone && row.status === 'draft' && <><Button to={link(id, '/edit')} tone="secondary">Edit draft</Button>
        <Button onClick={() => { setFailure(null); setAction('publish') }}>Preview publication</Button></>}
      {zone && row.status === 'published' && <Button tone="danger" onClick={() => { setFailure(null); setAction('archive') }}>Archive</Button>}
    </>} />
    {row.expires_at && <p>Expires {formatActivityTime(row.expires_at, timezone)}</p>}
    {cover && <ImagePreview src={cover.url} alt={cover.title || 'Announcement cover'} />}
    <Card><EventText value={row.message} /></Card>
    {row.references.length > 0 && <ReferenceCards references={row.references} />}
    <div className="actions">{row.assets.filter((item) => item.kind === 'document').map((item) =>
      <Button tone="secondary" key={item.id} href={item.url}>{item.title || 'Download attachment'}</Button>)}</div>
    {zone && row.status !== 'draft' && <div><Button tone="secondary" onClick={() => setShowRecipients(!showRecipients)}
      aria-expanded={showRecipients}>Publication recipients</Button></div>}
    {showRecipients && <Card className="stack">
      {recipients.error && <EventError error={recipients.error} retry={recipients.reload} />}
      {!recipients.data && !recipients.error && <Skeleton label="Loading recipients…" />}
      {recipients.data && <><DataTable label="Announcement recipients" rows={recipients.data.results}
        columns={[{ key: 'name', label: 'Organization' }, { key: 'kind', label: 'Type' }, { key: 'code', label: 'Code' }, { key: 'parent', label: 'Parent at publication' }]} />
        <Pagination {...recipients.data} {...{ page }} onChange={setPage} /></>}
    </Card>}
    {action && <ConfirmDialog title={action === 'publish' ? 'Publish announcement?' : 'Archive announcement?'}
      confirmLabel={action === 'publish' ? 'Publish' : 'Archive'} busy={busy} destructive={action === 'archive'}
      disabled={action === 'publish' && !preview.data} onConfirm={confirm} onClose={() => setAction('')}>
      <FormError error={failure || preview.error} />
      {action === 'publish' && !preview.data && !preview.error && <Skeleton label="Checking recipients…" />}
      {action === 'publish' && preview.data && <>
        <p>{preview.data.counts.cluster} Clusters and {preview.data.counts.unit} Units.</p>
        {preview.data.scheduled_at && <p>Scheduled for {formatActivityTime(preview.data.scheduled_at, timezone)}</p>}
        <ul>{Object.entries(preview.data.samples).flatMap(([kind, rows]) => rows.map((target) =>
          <li key={kind + target.id}>{target.name} · {target.code}</li>))}</ul>
      </>}
    </ConfirmDialog>}
  </section>
}

export function AnnouncementFormPage() {
  const { id } = useParams()
  const result = useData(id ? path + id + '/' : null)
  if (result.error) return <EventError error={result.error} retry={result.reload} />
  if (id && !result.data) return <Skeleton label="Loading announcement draft…" />
  if (id && result.data.status !== 'draft') return <EmptyState title="This announcement is read-only" />
  return <AnnouncementForm key={id || 'new'} initial={result.data} refresh={result.reload} />
}

function Targets({ kind, selected, setSelected }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const result = useData(path + 'targets/?' + new URLSearchParams({ kind, search, page }), { delay: search ? 250 : 0 })
  return <Card className="stack">
    <SectionHeader title={kind === 'cluster' ? 'Select Clusters' : 'Select Units'} description={`${selected.length} selected`} />
    <SearchField label={`Search ${kind}s`} maxLength={150} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
    {result.error && <EventError error={result.error} retry={result.reload} />}
    {result.data?.results.map((item) => <Checkbox key={item.id} label={`${item.name} · ${item.code}`}
      checked={selected.includes(item.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} />)}
    {result.data?.count > 0 && <Pagination {...result.data} {...{ page }} onChange={setPage} />}
  </Card>
}

function AnnouncementForm({ initial, refresh }) {
  const { timezone } = useBranding()
  const navigate = useNavigate()
  const [saved, setSaved] = useState(null)
  const [baseline, setBaseline] = useState(() => ({
    title: initial?.title || '', message: initial?.message || '', priority: initial?.priority || 'normal',
    featured: initial?.featured || false, target_type: initial?.target_type || 'both', target_mode: initial?.target_mode || 'all',
    cluster_ids: initial?.cluster_ids || [], unit_ids: initial?.unit_ids || [], references: initial?.references || [],
    scheduled_at: initial?.scheduled_at ? localDateTime(initial.scheduled_at, timezone) : '',
    expires_at: initial?.expires_at ? localDateTime(initial.expires_at, timezone) : '',
  }))
  const [form, setForm] = useState(baseline)
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)
  const guard = useUnsaved(dirty)
  useEffect(() => { if (saved) navigate(link(saved), { replace: true }) }, [saved, navigate])
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  function save(event) {
    event.preventDefault()
    submit(async () => {
      setError(null)
      try {
        const body = {
          ...form, scheduled_at: form.scheduled_at || null, expires_at: form.expires_at || null,
          cluster_ids: form.target_mode === 'selected' && form.target_type !== 'unit' ? form.cluster_ids : [],
          unit_ids: form.target_mode === 'selected' && form.target_type !== 'cluster' ? form.unit_ids : [],
          ...(initial ? { version: initial.version } : {}),
        }
        const item = await apiRequest(path + (initial ? initial.id + '/edit/' : 'new/'),
          { method: initial ? 'PUT' : 'POST', body })
        setBaseline(form); setSaved(item.id)
      } catch (failure) { setError(failure) }
    })
  }
  function file(kind, source) {
    if (!source) return
    submit(async () => {
      setError(null)
      try {
        const body = new FormData()
        body.set('file', source); body.set('kind', kind); body.set('title', source.name.slice(0, 120))
        await apiUpload(path + initial.id + '/assets/', body)
        refresh()
      } catch (failure) { setError(failure) }
    })
  }
  return <section className="stack">
    <PageHeader title={initial ? 'Edit announcement' : 'Create announcement'} actions={<Button tone="secondary" to="/announcements">Announcements</Button>} />
    <FormError {...{ error }} />
    <form onSubmit={save} className="stack">
      <fieldset disabled={busy} className="stack">
        <Input label="Title" required maxLength={150} value={form.title} onChange={(event) => change('title', event.target.value)} />
        <Textarea label="Message" required maxLength={16000} value={form.message} hint="Use headings, lists, and bold text."
          onChange={(event) => change('message', event.target.value)} />
        <div className="form-grid">
          <Select label="Priority" value={form.priority} onChange={(event) => change('priority', event.target.value)}>
            {['normal', 'high', 'urgent'].map((key) => <option key={key}>{key}</option>)}</Select>
          <Checkbox label="Featured" checked={form.featured} onChange={(event) => change('featured', event.target.checked)} />
          <Input label={`Scheduled visibility (${timezone})`} type="datetime-local" value={form.scheduled_at} onChange={(event) => change('scheduled_at', event.target.value)} />
          <Input label={`Expires (${timezone})`} type="datetime-local" value={form.expires_at} onChange={(event) => change('expires_at', event.target.value)} />
          <Select label="Organization type" value={form.target_type} onChange={(event) => change('target_type', event.target.value)}>
            <option value="both">Cluster and Unit</option><option value="cluster">Cluster</option><option value="unit">Unit</option>
          </Select>
          <Select label="Audience" value={form.target_mode} onChange={(event) => change('target_mode', event.target.value)}>
            <option value="all">All eligible</option><option value="selected">Selected organizations</option>
          </Select>
        </div>
        {form.target_mode === 'selected' && ['cluster', 'unit'].filter((kind) => form.target_type === 'both' || form.target_type === kind)
          .map((kind) => <Targets key={kind} {...{ kind }} selected={form[kind + '_ids']} setSelected={(ids) => change(kind + '_ids', ids)} />)}
        <ReferenceFields references={form.references} onChange={(value) => change('references', value)} />
      </fieldset>
      <div><Button type="submit" busy={busy} disabled={Boolean(initial && !dirty)}>Save draft</Button></div>
    </form>
    {initial && <Card className="stack">
      <SectionHeader title="Cover and attachments" description="Save unsaved changes before managing files." />
      <FileUpload label="Cover image" accept="image/png,image/jpeg,image/webp" disabled={busy || dirty} onFiles={([source]) => file('cover', source)} />
      <FileUpload label="PDF attachment" accept="application/pdf,.pdf" disabled={busy || dirty} onFiles={([source]) => file('document', source)} />
      {initial.assets.map((asset) => <div className="actions" key={asset.id}><Button href={asset.url} tone="quiet">{asset.title || asset.kind}</Button>
        <Button tone="danger" disabled={busy || dirty} onClick={() => submit(async () => {
          try {
            await apiRequest(path + initial.id + '/assets/' + asset.id + '/', { method: 'DELETE' })
            refresh()
          } catch (failure) { setError(failure) }
        })}>Remove</Button></div>)}
    </Card>}
    {guard.dialog}
  </section>
}

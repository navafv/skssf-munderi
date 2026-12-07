import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { RichTextField } from '../components/RichTextField'
import { FormError } from '../components/AuthForm'
import { EventError, EventText, ReferenceCards } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { Alert, Badge, Button, Card, Checkbox, DateTimeInput, DataTable, EmptyState, FileUpload, FilterBar, ImagePreview, Input,
  PageHeader, Pagination, SearchField, SectionHeader, Select, Skeleton } from '../components/ui'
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
const kinds = ['cluster', 'unit']
const typeLabels = { cluster: 'Clusters', unit: 'Units', both: 'Clusters and Units' }
const creationAudience = { target_type: 'both', target_mode: 'all', cluster_ids: [], unit_ids: [] }
const sortedIds = (ids) => [...new Set(ids)].sort((a, b) => a - b)
const includesKind = (type, kind) => type === 'both' || type === kind

function readAudience(data) {
  if (!data || typeof data !== 'object') return null
  const { target_type, target_mode, cluster_ids, unit_ids } = data
  if (!['cluster', 'unit', 'both'].includes(target_type) || !['all', 'selected'].includes(target_mode)) return null
  const validIds = (ids) => Array.isArray(ids) && ids.length <= 1000
    && ids.every((id) => Number.isSafeInteger(id) && id > 0)
  if (!validIds(cluster_ids) || !validIds(unit_ids)) return null
  if (target_mode === 'all' && (cluster_ids.length || unit_ids.length)) return null
  if (target_mode === 'selected' && ((!cluster_ids.length && !unit_ids.length)
    || (target_type === 'cluster' && unit_ids.length) || (target_type === 'unit' && cluster_ids.length))) return null
  return { target_type, target_mode, cluster_ids: sortedIds(cluster_ids), unit_ids: sortedIds(unit_ids) }
}

function expandsAudience(previous, proposed) {
  return kinds.some((kind) => {
    if (previous.target_mode === 'all' && includesKind(previous.target_type, kind)) return false
    if (proposed.target_mode === 'all') return includesKind(proposed.target_type, kind)
    const previousIds = new Set(previous[kind + '_ids'])
    return proposed[kind + '_ids'].some((id) => !previousIds.has(id))
  })
}

function targetLabel(kind, id, labels) {
  const item = labels?.[kind]?.[id]
  return item ? `${item.name} · ${item.code}` : `Organization #${id}`
}

function savedLabels(targets) {
  return Object.fromEntries(kinds.map((kind) => {
    const rows = targets?.[kind]
    const labels = Array.isArray(rows) ? rows.filter((item) =>
      Number.isSafeInteger(item?.id) && typeof item.name === 'string' && typeof item.code === 'string') : []
    return [kind, Object.fromEntries(labels.map((item) => [item.id, item]))]
  }))
}

function AudienceScope({ audience, labels }) {
  return <div>
    <p>{audience.target_mode === 'all' ? 'All eligible' : 'Selected'} {typeLabels[audience.target_type]}</p>
    {audience.target_mode === 'selected' && kinds.filter((kind) => includesKind(audience.target_type, kind)).map((kind) => {
      const ids = audience[kind + '_ids']
      return <details key={kind}>
        <summary>{typeLabels[kind]} ({ids.length})</summary>
        <ul>{ids.map((id) => <li key={id}>{targetLabel(kind, id, labels)}</li>)}</ul>
      </details>
    })}
  </div>
}

function AudienceLoadError({ retry }) {
  return <EventError error={new Error('The saved announcement audience is missing or invalid. Reload the draft before editing or publishing.')} {...{ retry }} />
}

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
  const isZoneDraft = zone && row.status === 'draft'
  const draftAudience = isZoneDraft ? readAudience(row) : null
  const previewAudience = preview.data ? readAudience(preview.data) : null
  const canPublish = draftAudience && previewAudience && typeof preview.data.token === 'string' && preview.data.token.length > 0
    && preview.data.version === row.version
    && JSON.stringify(previewAudience) === JSON.stringify(draftAudience)
  function reloadDraft() {
    setAction('')
    result.reload()
  }
  function confirm() {
    if (action === 'publish' && !canPublish) return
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
      {isZoneDraft && draftAudience && <><Button to={link(id, '/edit')} tone="secondary">Edit draft</Button>
        <Button onClick={() => { setFailure(null); setAction('publish') }}>Preview publication</Button></>}
      {zone && row.status === 'published' && <Button tone="danger" onClick={() => { setFailure(null); setAction('archive') }}>Archive</Button>}
    </>} />
    {isZoneDraft && !draftAudience && <AudienceLoadError retry={reloadDraft} />}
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
      disabled={action === 'publish' && !canPublish} onConfirm={confirm} onClose={() => setAction('')}>
      <FormError error={failure || preview.error} />
      {action === 'publish' && !preview.data && !preview.error && <Skeleton label="Checking recipients…" />}
      {action === 'publish' && preview.data && !canPublish && <EventError
        error={new Error('The publication preview does not match this draft. Reload it before publishing.')} retry={reloadDraft} />}
      {action === 'publish' && canPublish && <>
        <p>{previewAudience.target_mode === 'all' ? 'All eligible' : 'Selected'} {typeLabels[previewAudience.target_type]}</p>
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
  if (id && result.data === undefined) return <Skeleton label="Loading announcement draft…" />
  if (id && !result.data) return <AudienceLoadError retry={result.reload} />
  if (id && result.data.status !== 'draft') return <EmptyState title="This announcement is read-only" />
  const audience = id ? readAudience(result.data) : creationAudience
  if (!audience) return <AudienceLoadError retry={result.reload} />
  return <AnnouncementForm key={id || 'new'} initial={result.data} initialAudience={audience} refresh={result.reload} />
}

function Targets({ kind, selected, labels, setSelected, remember }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const result = useData(path + 'targets/?' + new URLSearchParams({ kind, search, page }), { delay: search ? 250 : 0 })
  return <Card className="stack">
    <SectionHeader title={kind === 'cluster' ? 'Select Clusters' : 'Select Units'} description={`${selected.length} selected`} />
    {selected.length > 0 && <details>
      <summary>Selected {typeLabels[kind]}</summary>
      <ul>{selected.map((id) => <li key={id}>
        <Checkbox label={targetLabel(kind, id, labels)} checked
          onChange={() => setSelected((ids) => ids.filter((selectedId) => selectedId !== id))} />
      </li>)}</ul>
    </details>}
    <SearchField label={`Search ${kind}s`} maxLength={150} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
    {result.error && <EventError error={result.error} retry={result.reload} />}
    {result.data?.results.map((item) => <Checkbox key={item.id} label={`${item.name} · ${item.code}`}
      checked={selected.includes(item.id)} onChange={(event) => {
        const checked = event.target.checked
        if (checked) remember(kind, item)
        setSelected((ids) => checked ? sortedIds([...ids, item.id]) : ids.filter((id) => id !== item.id))
      }} />)}
    {result.data?.count > 0 && <Pagination {...result.data} {...{ page }} onChange={setPage} />}
  </Card>
}

function AnnouncementForm({ initial, initialAudience, refresh }) {
  const { timezone } = useBranding()
  const navigate = useNavigate()
  const [saved, setSaved] = useState(null)
  const [baseline] = useState(() => ({
    title: initial?.title || '', message: initial?.message || '', priority: initial?.priority || 'normal',
    featured: initial?.featured || false, ...initialAudience, references: initial?.references || [],
    scheduled_at: initial?.scheduled_at ? localDateTime(initial.scheduled_at, timezone) : '',
    expires_at: initial?.expires_at ? localDateTime(initial.expires_at, timezone) : '',
  }))
  const [form, setForm] = useState(baseline)
  const [labels, setLabels] = useState(() => savedLabels(initial?.selected_targets))
  const [confirmation, setConfirmation] = useState(null)
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()
  const proposed = {
    target_type: form.target_type, target_mode: form.target_mode,
    cluster_ids: form.target_mode === 'selected' && includesKind(form.target_type, 'cluster') ? sortedIds(form.cluster_ids) : [],
    unit_ids: form.target_mode === 'selected' && includesKind(form.target_type, 'unit') ? sortedIds(form.unit_ids) : [],
  }
  const dirty = !saved && JSON.stringify({ ...form, ...proposed }) !== JSON.stringify(baseline)
  const guard = useUnsaved(dirty)
  useEffect(() => { if (saved) navigate(link(saved), { replace: true }) }, [saved, navigate])
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  function remember(kind, item) {
    setLabels((old) => ({ ...old, [kind]: { ...old[kind], [item.id]: item } }))
  }
  function save(event) {
    event.preventDefault()
    if (busy || confirmation || saved || (initial && !dirty)) return
    setError(null)
    const audience = readAudience(proposed)
    if (!audience) {
      setError(new Error('Select at least one compatible organization for a selected audience. Each organization type supports up to 1,000 selections.'))
      return
    }
    const body = {
      ...form, ...audience, scheduled_at: form.scheduled_at || null, expires_at: form.expires_at || null,
      ...(initial ? { version: initial.version } : {}),
    }
    if (initial && JSON.stringify(audience) !== JSON.stringify(initialAudience)) {
      setConfirmation({ body, audience, expansion: expandsAudience(initialAudience, audience) })
      return
    }
    persist(body)
  }
  function persist(body) {
    submit(async () => {
      setError(null)
      try {
        const item = await apiRequest(path + (initial ? initial.id + '/edit/' : 'new/'),
          { method: initial ? 'PUT' : 'POST', body })
        setConfirmation(null)
        setSaved(item.id)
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
    {!confirmation && <FormError {...{ error }} />}
    <form onSubmit={save} className="stack">
      <fieldset disabled={busy || Boolean(confirmation) || Boolean(saved)} className="stack">
        <Input label="Title" required maxLength={150} value={form.title} onChange={(event) => change('title', event.target.value)} />
        <RichTextField label="Message" required maxLength={16000} value={form.message}
          onChange={(event) => change('message', event.target.value)} />
        <div className="form-grid">
          <Select label="Priority" value={form.priority} onChange={(event) => change('priority', event.target.value)}>
            {['normal', 'high', 'urgent'].map((key) => <option key={key}>{key}</option>)}</Select>
          <Checkbox label="Featured" checked={form.featured} onChange={(event) => change('featured', event.target.checked)} />
          <DateTimeInput label={`Scheduled visibility (${timezone})`} value={form.scheduled_at} onChange={(event) => change('scheduled_at', event.target.value)} />
          <DateTimeInput label={`Expires (${timezone})`} value={form.expires_at} onChange={(event) => change('expires_at', event.target.value)} />
          <Select label="Organization type" value={form.target_type} onChange={(event) => change('target_type', event.target.value)}>
            <option value="both">Cluster and Unit</option><option value="cluster">Cluster</option><option value="unit">Unit</option>
          </Select>
          <Select label="Audience" value={form.target_mode} onChange={(event) => change('target_mode', event.target.value)}>
            <option value="all">All eligible</option><option value="selected">Selected organizations</option>
          </Select>
        </div>
        {form.target_mode === 'selected' && kinds.filter((kind) => includesKind(form.target_type, kind))
          .map((kind) => <Targets key={kind} {...{ kind, labels, remember }} selected={form[kind + '_ids']}
            setSelected={(update) => setForm((old) => ({ ...old, [kind + '_ids']: update(old[kind + '_ids']) }))} />)}
        <ReferenceFields references={form.references} onChange={(value) => change('references', value)} />
      </fieldset>
      <div><Button type="submit" busy={busy} disabled={Boolean(confirmation || saved || (initial && !dirty))}>Save draft</Button></div>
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
    {confirmation && <ConfirmDialog title={confirmation.expansion ? 'Confirm audience expansion' : 'Confirm audience change'}
      confirmLabel="Save changed audience" destructive={confirmation.expansion} busy={busy}
      onClose={() => { setConfirmation(null); setError(null) }}
      onConfirm={() => persist({ ...confirmation.body, confirm_audience_change: true })}>
      <div className="stack">
        <FormError {...{ error }} />
        {confirmation.expansion && <Alert tone="warning">The proposed scope can include organizations outside the saved audience.</Alert>}
        <div><h3>Saved scope</h3><AudienceScope audience={initialAudience} {...{ labels }} /></div>
        <div><h3>Proposed scope</h3><AudienceScope audience={confirmation.audience} {...{ labels }} /></div>
      </div>
    </ConfirmDialog>}
    {guard.dialog}
  </section>
}

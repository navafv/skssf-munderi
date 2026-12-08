import { Megaphone, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { RichTextField } from '../components/RichTextField'
import { fieldError, FormError } from '../components/AuthForm'
import { EventError, EventText, ReferenceCards } from '../components/EventParts'
import { DirectorySearch, useDirectoryQuery } from '../components/DirectorySearch'
import { RecipientSelector } from '../components/events/RecipientSelector'
import { useToast } from '../components/Toast'
import { ConfirmDialog, RowActions } from '../components/overlays'
import { AdvancedFilters, Alert, AttachmentList, BackLink, Button, Card, DateTimeInput, DataTable, EmptyState, FileUpload, FormActions,
  ImagePreview, Input, LinkTabs, PageContainer, PageHeader, Pagination, SectionHeader, Select, Skeleton, StatusIndicator, TextLink, UploadProgress } from '../components/ui'
import { apiRequest, apiUpload } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatActivityTime, useBranding } from '../lib/branding'
import { localDateTime } from '../lib/events'
import { editorReturn, useEditorOrigin, useListOrigin } from '../lib/navigation'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { ReferenceFields } from '../components/ReferenceFields'

const path = 'announcements/'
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
  return item ? [item.name, item.code].filter(Boolean).join(' · ') : `Organization #${id}`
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

const announcementViews = { all: 'All', draft: 'Drafts', scheduled: 'Scheduled', published: 'Published', archived: 'Archived' }
const announcementStatus = (row) => row.status === 'published' && Date.parse(row.visible_at) > Date.now() ? 'scheduled' : row.status

export function AnnouncementPage() {
  const zone = useAuth().user.role === 'zone'
  const [expanded, setExpanded] = useState(null)
  const origin = useListOrigin()
  const { values, update, clear } = useDirectoryQuery({ page: 1, search: '', ...(zone && { status: '' }) })
  const request = values.status === 'scheduled' ? 'published' : values.status || ''
  const phase = zone && ['scheduled', 'published'].includes(values.status) ? values.status : ''
  const result = useData(path + '?' + new URLSearchParams({ page: values.page, search: values.search, status: request }),
    { delay: values.search.trim() ? 250 : 0 })
  const rows = result.data?.results.filter((row) => !phase || announcementStatus(row) === phase)
  return <section className="stack office-workspace">
    <PageHeader title="Announcements" actions={zone && <Button to="/announcements/new" state={origin} icon={Plus}>New announcement</Button>} />
    {zone && <LinkTabs label="Announcement status" current={values.status || 'all'} items={Object.entries(announcementViews).map(([id, label]) => ({
      id, label, to: '/announcements?' + new URLSearchParams({ ...(id !== 'all' && { status: id }), ...(values.search && { search: values.search }) }),
    }))} />}
    <DirectorySearch label="Search announcements" placeholder="Title or message" value={values.search} onSearch={(search) => update({ search, page: 1 })} />
    {phase && <p className="muted">Visibility status applies to each page of published records. Use pagination to see more.</p>}
    {result.error && <EventError error={result.error} retry={() => values.page === 1 ? result.reload() : update({ page: 1 })} />}
    {!result.data && !result.error && <Skeleton label="Loading announcements…" />}
    {rows?.length === 0 && <EmptyState title={phase ? `No ${phase} announcements on this page` :
      values.search ? 'No announcements match your search' : 'No announcements'}
      action={values.search && <Button tone="outline" onClick={clear}>Clear search</Button>} />}
    {rows?.length > 0 && <ul className="office-notice-list">{rows.map((item) =>
      <li key={item.id}><AnnouncementCard {...{ item, zone, origin }} open={expanded === item.id}
        onToggle={() => setExpanded(expanded === item.id ? null : item.id)} /></li>)}</ul>}
    {result.data?.count > 0 && <Pagination {...result.data} page={values.page} onChange={(page) => update({ page })} />}
  </section>
}

function AnnouncementCard({ item, zone, origin, open, onToggle }) {
  const { timezone } = useBranding()
  const status = announcementStatus(item)
  const date = item.visible_at || item.scheduled_at || item.created_at
  const previewId = useId()
  return <Card as="article" className="office-notice-row">
    <Megaphone aria-hidden="true" className="office-notice-icon" />
    <div className="stack compact-stack">
      <h2><TextLink to={link(item.id)} state={origin}>{item.title}</TextLink></h2>
      <p className="muted"><time dateTime={date}>{formatActivityTime(date, timezone)}</time></p>
      {zone && <StatusIndicator {...{ status }} />}
      <div><Button tone="ghost" onClick={onToggle} aria-expanded={open} aria-controls={previewId}>
        {open ? 'Hide preview' : 'Quick preview'}</Button></div>
      <div id={previewId}>{open && <AnnouncementExcerpt id={item.id} {...{ zone, origin }} />}</div>
    </div>
    {zone && <RowActions label="Announcement actions">{(close) => <>
      <TextLink className="menu-item" to={link(item.id)} state={origin} onClick={close}>Open announcement</TextLink>
      {item.status === 'draft' && <TextLink className="menu-item" to={link(item.id, '/edit')} state={origin} onClick={close}>Edit draft</TextLink>}
    </>}</RowActions>}
  </Card>
}

function AnnouncementExcerpt({ id, zone, origin }) {
  const { data, error, reload } = useData(path + id + '/')
  if (error) return <EventError {...{ error }} retry={reload} />
  if (!data) return <Skeleton label="Loading announcement preview…" lines={2} />
  const audience = zone ? readAudience(data) : null
  const attachments = data.assets.filter(({ kind }) => kind === 'document').length
  const message = data.message.replace(/^(?:#{1,3}|[-*])\s+/gmu, '').replace(/\*\*/gu, '').trim()
  return <div className="stack compact-stack">
    <p className="office-notice-excerpt">{message}</p>
    {audience && <small>{audience.target_mode === 'all' ? 'All eligible' : 'Selected'} {typeLabels[audience.target_type]}</small>}
    {attachments > 0 && <small>{attachments} {attachments === 1 ? 'attachment' : 'attachments'}</small>}
    <TextLink to={link(id)} state={origin}>Read full announcement</TextLink>
  </div>
}

export function AnnouncementDetailPage() {
  const { id } = useParams()
  return <AnnouncementDetail key={id} {...{ id }} />
}

function AnnouncementDetail({ id }) {
  const editorOrigin = useEditorOrigin()
  const zone = useAuth().user.role === 'zone'
  const { timezone } = useBranding()
  const result = useData(path + id + '/', { keepOnReload: true })
  const toast = useToast()
  const [action, setAction] = useState('')
  const [showRecipients, setShowRecipients] = useState(false)
  const [page, setPage] = useState(1)
  const preview = useData(action === 'publish' ? path + id + '/actions/' : null)
  const recipients = useData(zone && showRecipients ? path + id + '/recipients/?page=' + page : null)
  const [failure, setFailure] = useState(null)
  const { busy, submit } = useSubmission()
  if (result.error) return <EventError error={result.error} retry={result.reload} />
  const row = result.data
  if (!row) return <Skeleton label="Loading announcement…" />
  const isZoneDraft = zone && row.status === 'draft'
  const storedAudience = zone ? readAudience(row) : null
  const draftAudience = isZoneDraft ? storedAudience : null
  const previewAudience = preview.data ? readAudience(preview.data) : null
  const canPublish = !result.refreshing && draftAudience && previewAudience && typeof preview.data.token === 'string' && preview.data.token.length > 0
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
        await apiRequest(path + id + '/actions/', { method: 'POST', body: { action, ...(action === 'publish' ? { token: preview.data.token } : {}) } })
        setAction('')
        toast({ message: action === 'archive' ? 'Announcement archived.' : 'Announcement publication saved.' })
        result.reload()
      } catch (error) { setFailure(error) }
    })
  }
  const cover = row.assets.find((item) => item.kind === 'cover')
  return <PageContainer as="section" width="form" className="stack office-workspace">
    <PageHeader title={row.title} description={row.visible_at ? formatActivityTime(row.visible_at, timezone) : 'Announcement draft'} actions={<>
      <BackLink to="/announcements" className="desktop-back-action">Announcements</BackLink>
      {isZoneDraft && draftAudience && !result.refreshing && <><Button to={link(id, '/edit')} state={editorOrigin} tone="secondary">Edit draft</Button>
        <Button onClick={() => { setFailure(null); setAction('publish') }}>Preview publication</Button></>}
      {zone && row.status === 'published' && !result.refreshing && <Button tone="danger" onClick={() => { setFailure(null); setAction('archive') }}>Archive</Button>}
    </>} />
    {isZoneDraft && !draftAudience && <AudienceLoadError retry={reloadDraft} />}
    {zone && <div><StatusIndicator status={announcementStatus(row)} /></div>}
    {storedAudience && <Card className="stack compact-stack">
      <SectionHeader title={isZoneDraft ? 'Saved audience' : 'Audience scope'} />
      {isZoneDraft ? <AudienceScope audience={storedAudience} labels={savedLabels(row.selected_targets)} />
        : <p>{storedAudience.target_mode === 'all' ? 'All eligible' : 'Selected'} {typeLabels[storedAudience.target_type]}</p>}
    </Card>}
    {row.expires_at && <p className="muted">Expires {formatActivityTime(row.expires_at, timezone)}</p>}
    <Card className="stack">
      {cover && <div className="office-notice-cover"><ImagePreview src={cover.url} alt={cover.title || 'Announcement cover'} contain /></div>}
      <EventText value={row.message} />
      {row.references.length > 0 && <ReferenceCards references={row.references} />}
      {row.assets.some((item) => item.kind === 'document') &&
        <AttachmentList label="Announcement attachments" items={row.assets.filter((item) => item.kind === 'document')} />}
    </Card>
    {zone && row.status !== 'draft' && <div><Button tone="secondary" onClick={() => setShowRecipients(!showRecipients)}
      aria-expanded={showRecipients}>Publication recipients</Button></div>}
    {showRecipients && <Card className="stack">
      {recipients.error && <EventError error={recipients.error} retry={recipients.reload} />}
      {!recipients.data && !recipients.error && <Skeleton label="Loading recipients…" />}
      {recipients.data && <><DataTable label="Announcement recipients" rows={recipients.data.results}
        columns={[{ key: 'name', label: 'Organization', rowHeader: true }, { key: 'kind', label: 'Type' }, { key: 'parent', label: 'Parent at publication' }]} />
        <Pagination {...recipients.data} {...{ page }} onChange={setPage} /></>}
    </Card>}
    {action && <ConfirmDialog title={action === 'publish' ? preview.data?.scheduled_at ? 'Confirm publication schedule' : 'Publish announcement?' : 'Archive announcement?'}
      confirmLabel={action === 'publish' ? preview.data?.scheduled_at ? 'Confirm schedule' : 'Publish' : 'Archive'} busy={busy} destructive={action === 'archive'}
      disabled={action === 'publish' && (!canPublish || Boolean(failure))} onConfirm={confirm} onClose={() => setAction('')}>
      <FormError error={failure || preview.error} />
      {preview.error && action === 'publish' && <Button tone="outline" onClick={preview.reload}>Retry publication preview</Button>}
      {failure && action === 'publish' && <Button tone="outline" onClick={reloadDraft} disabled={busy}>Reload draft and preview again</Button>}
      {action === 'publish' && !preview.data && !preview.error && <Skeleton label="Checking recipients…" />}
      {action === 'publish' && preview.data && !canPublish && <EventError
        error={new Error('The publication preview does not match this draft. Reload it before publishing.')} retry={reloadDraft} />}
      {action === 'publish' && canPublish && <>
        <p><strong>{row.title}</strong></p>
        <p>{previewAudience.target_mode === 'all' ? 'All eligible' : 'Selected'} {typeLabels[previewAudience.target_type]}</p>
        <p>{preview.data.counts.cluster} Clusters and {preview.data.counts.unit} Units.</p>
        {preview.data.scheduled_at && <p>Scheduled for {formatActivityTime(preview.data.scheduled_at, timezone)}</p>}
        <ul>{Object.entries(preview.data.samples).flatMap(([kind, rows]) => rows.map((target) =>
          <li key={kind + target.id}>{target.name} · {target.code}</li>))}</ul>
      </>}
    </ConfirmDialog>}
  </PageContainer>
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
  if (id && !validDraftMedia(result.data, Number(id))) return <EventError
    error={new Error('The draft version or media list could not be verified. Reload the draft to continue.')} retry={result.reload} />
  return <AnnouncementForm key={id || 'new'} initial={result.data} initialAudience={audience} refresh={result.reload} />
}

function announcementFields(initial, audience, timezone) {
  return {
    title: initial?.title || '', message: initial?.message || '',
    ...audience, references: initial?.references || [],
    scheduled_at: initial?.scheduled_at ? localDateTime(initial.scheduled_at, timezone) : '',
    expires_at: initial?.expires_at ? localDateTime(initial.expires_at, timezone) : '',
  }
}

function validDraftMedia(media, id) {
  return media?.id === id && Number.isSafeInteger(media.version) && media.version > 0 &&
    Array.isArray(media.assets) && media.assets.every((item) => Number.isSafeInteger(item?.id) &&
      typeof item.url === 'string' && ['cover', 'document'].includes(item.kind))
}

function AnnouncementForm({ initial, initialAudience, refresh }) {
  const { timezone } = useBranding()
  const navigate = useNavigate()
  const { state } = useLocation()
  const toast = useToast()
  const [progress, setProgress] = useState(null)
  const [queued, setQueued] = useState(null)
  const [remove, setRemove] = useState(null)
  const [saved, setSaved] = useState(null)
  const [media, setMedia] = useState(initial)
  const [mediaProblem, setMediaProblem] = useState(null)
  const minimumMediaVersion = useRef(initial?.version ?? 0)
  const mediaFocus = useRef(null)
  const mediaHeading = useRef(null)
  const [baseline] = useState(() => announcementFields(initial, initialAudience, timezone))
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
  useEffect(() => {
    if (!saved) return
    if (editorReturn(state, link(saved))) navigate(-1)
    else navigate(link(saved), { replace: true, state })
  }, [saved, navigate, state])
  useLayoutEffect(() => {
    const previous = mediaFocus.current
    if (busy || !previous) return
    mediaFocus.current = null
    if (document.activeElement === previous || document.activeElement === document.body) {
      const target = previous.isConnected && !previous.disabled ? previous : mediaHeading.current
      target?.focus({ preventScroll: true })
    }
  }, [busy, media, mediaProblem])
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  const rememberChoices = useCallback((kind, rows) => {
    setLabels((current) => ({ ...current, [kind]: { ...current[kind], ...Object.fromEntries(rows.map((row) => [row.id, row])) } }))
  }, [])
  function save(event) {
    event.preventDefault()
    if (busy || confirmation || saved || mediaProblem || (initial && !dirty)) return
    setError(null)
    const audience = readAudience(proposed)
    if (!audience) {
      setError(new Error('Select at least one compatible organization for a selected audience. Each organization type supports up to 1,000 selections.'))
      return
    }
    const body = {
      ...form, ...audience, scheduled_at: form.scheduled_at || null, expires_at: form.expires_at || null,
      ...(media ? { version: media.version } : {}),
    }
    if (initial && JSON.stringify(audience) !== JSON.stringify(initialAudience)) {
      setConfirmation({ body, audience, expansion: expandsAudience(initialAudience, audience) })
      return
    }
    persist(body)
  }
  function persist(body) {
    if (mediaProblem) return
    submit(async () => {
      setError(null)
      try {
        const item = await apiRequest(path + (initial ? initial.id + '/' : ''),
          { method: initial ? 'PATCH' : 'POST', body })
        setConfirmation(null)
        setSaved(item.id)
        toast({ message: 'Announcement draft saved.' })
      } catch (failure) {
        if (!initial || failure.status !== 409) {
          setError(failure)
          return
        }
        setConfirmation(null)
        if (await verifyDraft()) {
          setError(new Error('The attachments changed. Review them and save the draft again. Your edits are still here.'))
        }
      }
    })
  }
  async function verifyDraft() {
    try {
      const latest = await apiRequest(path + initial.id + '/?media_refresh=1')
      if (latest?.status && latest.status !== 'draft') {
        setMediaProblem({ message: 'The announcement is no longer a draft.', reload: true })
        return
      }
      const audience = readAudience(latest)
      if (!audience) throw new Error('The saved announcement audience is missing or invalid.')
      if (!validDraftMedia(latest, initial.id) || latest.status !== 'draft' ||
        latest.version < minimumMediaVersion.current) {
        throw new Error('The announcement version or media list could not be verified.')
      }
      if (latest.scheduled_at !== initial.scheduled_at || latest.expires_at !== initial.expires_at ||
        JSON.stringify(announcementFields(latest, audience, timezone)) !== JSON.stringify(baseline)) {
        setMediaProblem({ message: 'The saved announcement changed. Reload it to review the latest fields and audience.', reload: true })
        return
      }
      minimumMediaVersion.current = latest.version
      setMedia(latest)
      setMediaProblem(null)
      return latest
    } catch (failure) {
      setMediaProblem({ message: failure.message || 'The draft could not be refreshed.' })
      return false
    }
  }

  function changeMedia(operation, control, onVerified, onUncertain) {
    if (!media || busy || dirty || confirmation || saved || mediaProblem) return
    submit(async () => {
      mediaFocus.current = control
      setError(null)
      try {
        const result = await operation()
        minimumMediaVersion.current = media.version + 1
        const updated = result?.draft
        if (!validDraftMedia(updated, initial.id) || updated.version !== minimumMediaVersion.current ||
          JSON.stringify(readAudience(updated)) !== JSON.stringify(initialAudience)) {
          const latest = await verifyDraft()
          onUncertain?.(latest)
          return
        }
        setMedia(updated)
        onVerified?.()
      } catch (failure) {
        setError(failure)
        // A lost response or a version conflict can leave local media state out of date.
        if (![400, 413, 415].includes(failure.status)) {
          const latest = await verifyDraft()
          onUncertain?.(latest)
        }
      } finally {
        setProgress(null)
      }
    })
  }

  function upload(item, control) {
    if (!item) return
    changeMedia(() => {
      const body = new FormData()
      body.set('file', item.source)
      body.set('kind', item.kind)
      body.set('title', item.source.name.slice(0, 120))
      body.set('version', String(media.version))
      setProgress(0)
      return apiUpload(path + initial.id + '/files/', body, { onProgress: setProgress })
    }, control, () => { setQueued(null); toast({ message: 'Attachment uploaded.' }) }, (latest) => {
      if (latest?.version !== media.version) setQueued(null)
    })
  }
  function file(kind, source, control) {
    if (!source) return
    control.value = ''
    const item = { kind, source }
    setQueued(item)
    upload(item, control)
  }

  const cancel = initial && !state?.directlyFromList ? link(initial.id) : '/announcements'
  const mediaDisabled = busy || dirty || Boolean(confirmation || saved || mediaProblem)
  return <PageContainer as="section" width="form" className="stack office-workspace">
    <PageHeader title={initial ? 'Edit announcement' : 'New announcement'}
      actions={<BackLink to={cancel} className="desktop-back-action">Back</BackLink>} />
    {!confirmation && !queued && !remove && <FormError {...{ error }} />}
    <form onSubmit={save} className="stack">
      <fieldset disabled={busy || Boolean(confirmation || saved || mediaProblem)} className="stack">
        <Card className="stack">
          <SectionHeader title="Announcement" />
          <Input label="Title" required maxLength={150} value={form.title} error={fieldError(error, 'title')}
            onChange={(event) => change('title', event.target.value)} />
          <RichTextField label="Message" required maxLength={16000} value={form.message} error={fieldError(error, 'message')}
            onChange={(event) => change('message', event.target.value)} />
          <AdvancedFilters label="Schedule and expiry (optional)">
            <DateTimeInput label={`Scheduled visibility (${timezone})`} value={form.scheduled_at} error={fieldError(error, 'scheduled_at')}
              onChange={(event) => change('scheduled_at', event.target.value)} />
            <DateTimeInput label={`Expires (${timezone})`} value={form.expires_at} error={fieldError(error, 'expires_at')}
              onChange={(event) => change('expires_at', event.target.value)} />
          </AdvancedFilters>
        </Card>
        <Card className="stack">
          <SectionHeader title="Audience" />
          <div className="form-grid">
            <Select label="Organization type" value={form.target_type} error={fieldError(error, 'target_type')} onChange={(event) => change('target_type', event.target.value)}>
              <option value="both">Clusters and Units</option><option value="cluster">Clusters</option><option value="unit">Units</option>
            </Select>
            <Select label="Visibility" value={form.target_mode} error={fieldError(error, 'target_mode')} onChange={(event) => change('target_mode', event.target.value)}>
              <option value="all">All eligible organizations</option><option value="selected">Selected organizations</option>
            </Select>
          </div>
          {form.target_mode === 'selected' && <RecipientSelector type={form.target_type} selection={form} onChange={setForm}
            limitPerKind={1000} {...{ labels }} onLoaded={rememberChoices} disabled={busy} />}
        </Card>
        <ReferenceFields references={form.references} onChange={(value) => change('references', value)} />
      </fieldset>
      <FormActions sticky><Button type="submit" busy={busy} disabled={Boolean(confirmation || saved || mediaProblem || (initial && !dirty))}>Save draft</Button>
        <BackLink tone="outline" to={cancel} disabled={busy}>Cancel</BackLink>
      </FormActions>
    </form>
    {!initial ? <p className="muted">Save the draft before adding attachments or previewing publication.</p> : <Card className="stack">
      <div ref={mediaHeading} tabIndex={-1}><SectionHeader title="Cover and attachments" description={dirty ? 'Save changes before managing files.' : 'One cover image and up to eight PDFs.'} /></div>
      {mediaProblem && <Alert tone="warning" action={<Button tone="quiet" busy={busy}
        onClick={mediaProblem.reload ? () => guard.confirm(refresh) : () => submit(verifyDraft)}>
        {mediaProblem.reload ? 'Reload draft' : 'Retry draft refresh'}
      </Button>}>{mediaProblem.message}</Alert>}
      <div className="form-grid">
        <FileUpload label="Cover image" accept="image/png,image/jpeg,image/webp" disabled={mediaDisabled || media.assets.some((asset) => asset.kind === 'cover')}
          onFiles={([source], control) => file('cover', source, control)} />
        <FileUpload label="PDF attachment" accept="application/pdf,.pdf" disabled={mediaDisabled || media.assets.filter((asset) => asset.kind === 'document').length >= 8}
          onFiles={([source], control) => file('document', source, control)} />
      </div>
      {progress != null && <UploadProgress value={progress}>{queued?.source.name} · {progress === 100 ? 'Checking file…' : `${progress}%`}</UploadProgress>}
      {queued && !busy && <div className="stack compact-stack"><FormError {...{ error }} /><div className="actions"><small>{queued.source.name}</small>
        <Button tone="outline" disabled={mediaDisabled} onClick={(event) => upload(queued, event.currentTarget)}>Retry upload</Button>
        <Button tone="ghost" onClick={() => { setQueued(null); setError(null) }}>Clear selection</Button>
      </div></div>}
      <ul className="office-attachment-list">{media.assets.map((asset) => <li key={asset.id}>
        {asset.kind === 'cover' && <div className="office-attachment-thumb"><ImagePreview src={asset.thumbnail || asset.url} alt={asset.title || 'Cover image'} /></div>}
        <Button href={asset.url} tone="quiet">{asset.title || asset.kind}</Button>
        <Button tone="danger" disabled={mediaDisabled} onClick={() => setRemove(asset)}>Remove</Button>
      </li>)}</ul>
    </Card>}
    {remove && <ConfirmDialog title="Remove attachment?" confirmLabel="Remove file" destructive busy={busy}
      disabled={mediaDisabled} onClose={() => setRemove(null)} onConfirm={() => changeMedia(() =>
        apiRequest(path + initial.id + '/files/' + remove.id + '/?version=' + media.version, { method: 'DELETE' }),
      null, () => setRemove(null), () => setRemove(null))}><FormError {...{ error }} /></ConfirmDialog>}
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
  </PageContainer>
}

import { Download, ImagePlus, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormError } from '../components/AuthForm'
import { BottomSheet, ConfirmDialog, RowActions } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Badge, Button, Checkbox, EmptyState, FileUpload, FormActions, ImagePreview, InformationRow, Input, PhotoGallery, SectionHeader, Select, UploadProgress } from '../components/ui'
import { apiRequest, apiUpload } from '../lib/api'
import { eventPath } from '../lib/events'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const blank = { kind: 'image', title: '', caption: '', display_order: 0, zone_only: false }
const kindNames = { cover: 'Cover image', image: 'Reference image', document: 'Reference PDF' }

export function EventMediaGallery({ assets, actions }) {
  const photos = assets.filter((item) => item.kind !== 'document')
  const documents = assets.filter((item) => item.kind === 'document')
  if (!assets.length) return <EmptyState title="No media attached" />
  return <>
    {photos.length > 0 && <section className="stack compact-stack"><SectionHeader title="Images" as="h3" />
      <PhotoGallery label="Event images" photos={photos.map((item) => ({ id: item.id, src: item.thumbnail || item.url,
        alt: item.caption || item.title || kindNames[item.kind], caption: item.caption || item.title,
        fullSize: item.url, photoActions: <>
          {(item.zone_only || item.kind === 'cover') && <Badge tone={item.zone_only ? 'warning' : 'neutral'}>
            {item.zone_only ? 'Zone only' : 'Cover'}
          </Badge>}{actions?.(item)}
        </>,
      }))} /></section>}
    {documents.length > 0 && <section className="stack compact-stack"><SectionHeader title="Documents" as="h3" />
      <ul className="information-list">{documents.map((item) => <li key={item.id}>
        <InformationRow title={item.title || kindNames[item.kind]}
          description={[item.caption, item.zone_only && 'Zone only'].filter(Boolean).join(' · ')} icon={Download} actions={<>
          <Button href={item.url} tone="secondary" target="_blank" rel="noopener noreferrer" aria-label={`Open PDF: ${item.title || 'Reference'}`}>Open PDF</Button>
          {actions?.(item)}
        </>} />
      </li>)}</ul>
    </section>}
  </>
}

export function EventMedia({ event, onChange }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [editor, setEditor] = useState(null)
  const [draft, setDraft] = useState(blank)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [removal, setRemoval] = useState(null)
  const [failure, setFailure] = useState(null)
  const [progress, setProgress] = useState(null)
  const dirty = Boolean(editor && (file || JSON.stringify(editor.initial) !== JSON.stringify(draft)))
  const { confirm, dialog } = useUnsaved(dirty)
  const editable = ['draft', 'published'].includes(event.status)
  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const path = eventPath(event.id, 'files/')

  useEffect(() => {
    if (!file || draft.kind === 'document') { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file, draft.kind])

  function open(asset) {
    confirm(() => {
      const initial = asset ? Object.fromEntries(Object.keys(blank).map((key) => [key, asset[key]])) : blank
      setEditor({ asset, initial }); setDraft(initial); setFile(null); setFailure(null)
    })
  }

  function closeEditor() { confirm(() => { setEditor(null); setFile(null); setFailure(null) }) }

  function finish(message) {
    setEditor(null); setRemoval(null); setFile(null); setFailure(null); toast({ message }); onChange()
  }

  function save(eventSubmit) {
    eventSubmit.preventDefault()
    submit(async () => {
      setFailure(null)
      const { asset } = editor
      const data = new FormData()
      const { kind, ...values } = draft
      if (!asset) data.set('kind', kind)
      Object.entries(values).forEach(([key, value]) => data.set(key, value))
      if (file) data.set('file', file)
      try {
        const url = asset ? `${path}${asset.id}/` : path
        const method = asset ? 'PATCH' : 'POST'
        if (file) {
          setProgress(0)
          await apiUpload(url, data, { method, onProgress: setProgress })
        } else await apiRequest(url, { method, body: data })
        finish('Event media saved.')
      } catch (error) { setFailure(error) }
      finally { setProgress(null) }
    })
  }

  function remove() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(`${path}${removal.id}/`, { method: 'DELETE' })
        finish('Event media removed.')
      } catch (error) { setFailure(error) }
    })
  }

  return <section className="stack">
    <SectionHeader title="Media and reference files"
      description="One cover, up to 12 reference images and 10 static PDFs. Each upload may be up to 2 MB."
      actions={editable && <Button icon={ImagePlus} disabled={busy} onClick={() => open(null)}>Add media</Button>} />
    {editor && <BottomSheet title={editor.asset ? `Edit ${kindNames[draft.kind].toLowerCase()}` : 'Add event media'}
      onClose={closeEditor} {...{ busy }}><form className="stack" onSubmit={save} key={editor.asset?.id ?? 'new'}>
      <FormError error={failure} />
      {progress !== null && <UploadProgress value={progress} label="Event file upload progress">
        {progress === 100 ? 'Validating upload…' : `Uploading · ${progress}%`}
      </UploadProgress>}
      <fieldset disabled={busy} className="form-grid">
        {!editor.asset && <Select label="Media type" value={draft.kind} onChange={(event) => {
          const kind = event.target.value
          setFile(null)
          setDraft((current) => ({ ...current, kind, zone_only: kind === 'cover' ? false : current.zone_only }))
        }}>{Object.entries(kindNames).map(([kind, label]) => <option key={kind} value={kind} disabled={kind === 'cover' && Boolean(event.cover)}>{label}</option>)}</Select>}
        <Input label="Title" value={draft.title} maxLength={150} onChange={(event) => update('title', event.target.value)} />
        <Input label="Caption" value={draft.caption} maxLength={500} onChange={(event) => update('caption', event.target.value)} />
        <Input label="Display order" type="number" value={draft.display_order} required min={0} max={2147483647}
          onChange={(event) => update('display_order', event.target.value)} />
      </fieldset>
      {draft.kind !== 'cover' && <Checkbox label="Restrict to Zone administrators" checked={draft.zone_only}
        disabled={busy} onChange={(event) => update('zone_only', event.target.checked)} />}
      <FileUpload label={editor.asset ? 'Replacement file (optional)' : 'File'} key={draft.kind} required={!editor.asset}
        disabled={busy}
        accept={draft.kind === 'document' ? 'application/pdf,.pdf' : 'image/png,image/jpeg,image/webp'}
        hint={draft.kind === 'document' ? 'Unencrypted static PDF. Up to 80 pages.' : 'PNG, JPEG or WebP. Up to 2048 × 2048 pixels.'}
        onFiles={([source]) => setFile(source ?? null)} />
      {preview && <div className="event-form-cover"><ImagePreview src={preview} alt="Selected image preview" /></div>}
      <FormActions><Button type="submit" busy={busy} disabled={Boolean(editor.asset ? !dirty : !file)}>Save media</Button>
        <Button tone="secondary" disabled={busy} onClick={closeEditor}>Cancel</Button></FormActions>
    </form></BottomSheet>}
    <EventMediaGallery assets={event.assets} actions={editable ? (item) => <RowActions label={`Actions for ${item.title || kindNames[item.kind]}`}>
      {(close) => <>
        <button type="button" className="menu-item" disabled={busy} onClick={() => { close(); open(item) }}>
          <Pencil aria-hidden="true" />Edit or replace
        </button>
        <button type="button" className="menu-item" disabled={busy} onClick={() => { close(); confirm(() => {
          setEditor(null); setFailure(null); setRemoval(item)
        }) }}><Trash2 aria-hidden="true" />Remove</button>
      </>}
    </RowActions> : undefined} />
    {removal && <ConfirmDialog title={`Remove ${removal.title || kindNames[removal.kind].toLowerCase()}?`}
      description="This file will stop appearing on the event." confirmLabel="Remove file" destructive busy={busy}
      onConfirm={remove} onClose={() => { setRemoval(null); setFailure(null) }}><FormError error={failure} /></ConfirmDialog>}
    {dialog}
  </section>
}

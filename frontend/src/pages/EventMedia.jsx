import { Download, ImagePlus, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormError } from '../components/AuthForm'
import { ConfirmDialog } from '../components/overlays'
import { PhotoGallery } from '../components/presentation'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, Checkbox, EmptyState, FileUpload, ImagePreview, Input, SectionHeader, Select } from '../components/ui'
import { apiRequest, apiUpload } from '../lib/api'
import { eventPath } from '../lib/events'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const blank = { kind: 'image', title: '', caption: '', display_order: 0, zone_only: false }
const kindNames = { cover: 'Cover image', image: 'Reference image', document: 'Reference PDF' }

export function EventMediaGallery({ assets, actions }) {
  const photos = assets.filter((item) => item.kind !== 'document')
  if (!assets.length) return <EmptyState title="No media attached" />
  return <>
    {photos.length > 0 && <Card className="stack"><SectionHeader title="Gallery" />
      <PhotoGallery photos={photos.map((item) => ({ id: item.id, src: item.thumbnail || item.url,
        alt: item.caption || item.title || kindNames[item.kind], caption: item.caption || item.title,
        fullSize: item.url, photoActions: <>
          <Badge tone={item.zone_only ? 'warning' : 'neutral'}>{item.zone_only ? 'Zone only' : kindNames[item.kind]}</Badge>{actions?.(item)}
        </>,
      }))} /></Card>}
    {assets.filter((item) => item.kind === 'document').map((item) => <Card className="stack" key={item.id}>
      <SectionHeader title={item.title || kindNames[item.kind]} description={item.caption}
        actions={<Badge tone={item.zone_only ? 'warning' : 'neutral'}>{item.zone_only ? 'Zone only' : kindNames[item.kind]}</Badge>} />
      <div className="actions">
        <Button href={item.url} icon={Download} tone="secondary" target="_blank" rel="noopener noreferrer">
          {item.kind === 'document' ? 'Download PDF' : 'Open full image'}
        </Button>
        {actions?.(item)}
      </div>
    </Card>)}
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
  const path = eventPath(event.id, 'assets/')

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
    {editor && <Card><form className="stack" onSubmit={save} key={editor.asset?.id ?? 'new'}>
      <SectionHeader title={editor.asset ? `Edit ${kindNames[draft.kind].toLowerCase()}` : 'Add event media'} />
      <FormError error={failure} />
      {progress !== null && <div role="status">
        <p>{progress === 100 ? 'Validating upload…' : `Uploading · ${progress}%`}</p>
        <progress value={progress} max="100" aria-label="Event file upload progress" />
      </div>}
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
      {preview && <div className="organization-logo"><ImagePreview src={preview} alt="Selected image preview" /></div>}
      <div className="actions"><Button type="submit" busy={busy} disabled={Boolean(editor.asset ? !dirty : !file)}>Save media</Button>
        <Button tone="secondary" disabled={busy} onClick={() => confirm(() => { setEditor(null); setFile(null); setFailure(null) })}>Cancel</Button></div>
    </form></Card>}
    <EventMediaGallery assets={event.assets} actions={editable ? (item) => <>
      <Button icon={Pencil} tone="quiet" disabled={busy} onClick={() => open(item)}>Edit or replace</Button>
      <Button icon={Trash2} tone="quiet" disabled={busy} onClick={() => confirm(() => {
        setEditor(null); setFailure(null); setRemoval(item)
      })}>Remove</Button>
    </> : undefined} />
    {removal && <ConfirmDialog title={`Remove ${removal.title || kindNames[removal.kind].toLowerCase()}?`}
      description="This file will stop appearing on the event." confirmLabel="Remove file" destructive busy={busy}
      onConfirm={remove} onClose={() => { setRemoval(null); setFailure(null) }}><FormError error={failure} /></ConfirmDialog>}
    {dialog}
  </section>
}

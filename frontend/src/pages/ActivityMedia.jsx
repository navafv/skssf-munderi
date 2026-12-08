import { Check, FileText, ImagePlus, Pencil, Star, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { activityPath } from '../components/ActivityParts'
import { fieldError, FormError } from '../components/AuthForm'
import { BottomSheet, ConfirmDialog, RowActions } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Badge, Button, FileUpload, FormActions, ImagePreview, Input, SectionHeader, UploadProgress } from '../components/ui'
import { apiRequest, apiUpload } from '../lib/api'
import { useUnsaved } from '../lib/useUnsaved'

const accepted = { photo: 'image/jpeg,image/png,image/webp', document: 'application/pdf,.pdf' }
const names = { photo: 'Photo', document: 'Supporting PDF' }
const maxBytes = 2 * 1024 * 1024
const order = (rows) => [...rows].sort((a, b) => a.display_order - b.display_order || a.id - b.id)

function stagedUpdate(setQueue, key, fields) {
  setQueue((items) => items.map((item) => item.key === key ? { ...item, ...fields } : item))
}

function withMedia(record, { asset, version }) {
  const rows = record.media.filter((item) => item.id !== asset.id)
  return { ...record, version, media: order([...rows.map((item) => asset.is_cover ? { ...item, is_cover: false } : item), asset]) }
}

function mediaPath(id, correction, asset) {
  const root = activityPath(id, 'files/')
  if (asset) return root + (correction ? 'correction/' : 'draft/') + asset + '/'
  return root + (correction ? '?draft=correction' : '')
}

export async function uploadEvidence(record, correction, files, setQueue, onRecord, onConflict, signal) {
  let uploaded = 0
  let current = record
  for (const item of files) {
    if (signal?.aborted) break
    const body = new FormData()
    body.set('file', item.file)
    body.set('kind', item.kind)
    body.set('version', current.version)
    body.set('title', item.file.name.replace(/\.[^.]+$/u, '').slice(0, 150))
    if (item.caption) body.set('caption', item.caption)
    stagedUpdate(setQueue, item.key, { state: 'uploading', progress: 0, error: null })
    try {
      const result = await apiUpload(mediaPath(current.id, correction), body, {
        signal, onProgress: (progress) => stagedUpdate(setQueue, item.key, { progress }),
      })
      current = withMedia(current, result)
      onRecord(current)
      setQueue((items) => items.filter(({ key }) => key !== item.key))
      uploaded++
    } catch (error) {
      if (signal?.aborted) break
      stagedUpdate(setQueue, item.key, { state: 'failed', error })
      if (error.status === 409 || !error.status || error.status >= 500) onConflict(error)
      // Continue only after a definite file validation rejection.
      if (error.status !== 400 || !error.details?.file) break
    }
  }
  return { uploaded, complete: uploaded === files.length }
}

function LocalPhoto({ file }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url && <ImagePreview src={url} alt={file.name} />
}

function QueuedEvidence({ item, busy, canRetry, onRetry, setQueue }) {
  const update = (fields) => stagedUpdate(setQueue, item.key, fields)
  return <li className="evidence-row">
    {item.kind === 'photo' ? <div className="evidence-thumb"><LocalPhoto file={item.file} /></div>
      : <FileText aria-hidden="true" className="evidence-icon" />}
    <div className="stack compact-stack">
      <strong>{item.file.name}</strong>
      <div className="actions"><Badge tone={item.state === 'failed' ? 'danger' : 'neutral'}>
        {{ pending: 'Pending upload', uploading: 'Uploading', failed: 'Upload failed' }[item.state]}
      </Badge></div>
      {item.state === 'uploading' && <UploadProgress value={item.progress}>
        {item.progress === 100 ? 'Checking file…' : `${item.progress}% uploaded`}
      </UploadProgress>}
      {item.error && <FormError error={item.error} />}
      {item.kind === 'photo' && item.state !== 'uploading' && <Input label="Caption (optional)" value={item.caption}
        maxLength={500} disabled={busy} onChange={(event) => update({ caption: event.target.value })} />}
      <div className="actions">
        {item.state === 'failed' && canRetry && <Button tone="outline" disabled={busy} onClick={() => onRetry(item)}>Retry upload</Button>}
        <Button tone="ghost" icon={Trash2} disabled={busy} onClick={() => setQueue((items) => items.filter(({ key }) => key !== item.key))}>
          Remove pending file
        </Button>
      </div>
    </div>
  </li>
}

export function ActivityMediaEditor({ record, correction, queue, setQueue, busy, disabled, submit, onRecord, onConflict, onRecover, onUpload, settings, originalIds }) {
  const toast = useToast()
  const [editor, setEditor] = useState(null)
  const [removal, setRemoval] = useState(null)
  const [failure, setFailure] = useState(null)
  const [selectionMessage, setSelectionMessage] = useState('')
  const [progress, setProgress] = useState(null)
  const editingDirty = Boolean(editor && (editor.file || Object.entries(editor.fields).some(([key, value]) => String(editor.asset[key]) !== String(value))))
  const { confirm: discard } = useUnsaved(editingDirty)
  const locked = busy || disabled
  const uploaded = record?.media ?? []
  const photoMax = Math.min(20, settings?.max_photos ?? 20)
  const documentMax = Math.min(10, settings?.max_attachments ?? 10)
  const editorAvailable = !editor || uploaded.some(({ id }) => id === editor.asset.id)
  const removalAvailable = !removal || uploaded.some(({ id }) => id === removal.id)
  const pending = queue.filter(({ state }) => state === 'pending')

  function append(files, kind, input) {
    input.value = ''
    const max = kind === 'photo' ? photoMax : documentMax
    const bytes = Math.min(maxBytes, (kind === 'photo' ? settings?.max_photo_mb : settings?.max_attachment_mb) * 1024 * 1024 || maxBytes)
    const slots = Math.max(0, max - [...queue, ...uploaded].filter((item) => item.kind === kind).length)
    const acceptedFiles = files.filter((file) => file.size <= bytes)
    const next = acceptedFiles.slice(0, slots).map((file) =>
      ({ key: crypto.randomUUID(), file, kind, caption: '', state: 'pending' }))
    setQueue((items) => [...items, ...next])
    const output = []
    if (acceptedFiles.length < files.length) output.push(`Skipped ${files.length - acceptedFiles.length} over the ${bytes / 1024 / 1024} MB limit.`)
    if (next.length < acceptedFiles.length) output.push(`There is space for ${slots} more ${kind === 'photo' ? 'photos' : 'PDFs'}.`)
    setSelectionMessage(output.join(' '))
  }
  function openEditor(asset) {
    setFailure(null)
    setEditor({ asset, fields: { title: asset.title, caption: asset.caption, display_order: asset.display_order }, file: null })
  }
  function closeEditor() { discard(() => { setEditor(null); setFailure(null) }) }

  function change(asset, fields, file) {
    if (locked || !editorAvailable) return
    submit(async () => {
      setFailure(null)
      const url = mediaPath(record.id, correction, asset.id)
      const values = { version: record.version, ...fields }
      try {
        let result
        if (file) {
          const body = new FormData()
          for (const [key, value] of Object.entries(values)) body.set(key, value)
          body.set('file', file)
          setProgress(0)
          result = await apiUpload(url, body, { method: 'PATCH', onProgress: setProgress })
        } else result = await apiRequest(url, { method: 'PATCH', body: values })
        onRecord(withMedia(record, result))
        setEditor(null)
        toast({ message: 'Evidence updated.' })
      } catch (error) { handleFailure(error) }
      finally { setProgress(null) }
    })
  }
  function handleFailure(error) {
    setFailure(error)
    if (error.status === 409 || !error.status || error.status >= 500) onConflict(error)
  }
  function removeFile() {
    if (locked || !removalAvailable) return
    submit(async () => {
      setFailure(null)
      try {
        const result = await apiRequest(mediaPath(record.id, correction, removal.id), { method: 'DELETE', body: { version: record.version } })
        onRecord({ ...record, version: result.version, media: record.media.filter(({ id }) => id !== removal.id) })
        setRemoval(null)
        toast({ message: 'Evidence removed from this draft.' })
      } catch (error) { handleFailure(error) }
    })
  }

  const removedExisting = correction ? [...originalIds].filter((id) => !uploaded.some((asset) => asset.id === id)).length : 0
  const thumb = (item) => item.kind === 'photo' ? <div className="evidence-thumb">
    <ImagePreview src={item.thumbnail || item.url} alt={item.caption || item.title || 'Activity photograph'} />
  </div> : <FileText aria-hidden="true" className="evidence-icon" />

  return <section className="activity-form-section stack" aria-label="Photos and supporting evidence">
    <SectionHeader title="Photos and supporting evidence" description="Choose photos from your gallery or use your camera. Supporting documents use PDF." />
    <div className="evidence-pickers">
      <FileUpload label="Choose photos" multiple disabled={locked} accept={accepted.photo} onFiles={(files, input) => append(files, 'photo', input)} />
      <FileUpload label="Take a photo" className="input file-field" capture="environment" disabled={locked} accept="image/*"
        onFiles={(files, input) => append(files, 'photo', input)} />
      <FileUpload label="Choose PDFs (optional)" multiple disabled={locked} accept={accepted.document}
        onFiles={(files, input) => append(files, 'document', input)} />
    </div>
    <p className="muted">JPEG, PNG or WebP photos and static PDFs. Each file may be up to 2 MB. Saved photos are resized by the portal.</p>
    {selectionMessage && <p className="activity-warning-text" role="status">{selectionMessage}</p>}
    {queue.length > 0 && <ul className="evidence-list" aria-label="Files awaiting upload">
      {queue.map((item) => <QueuedEvidence key={item.key} {...{ item, setQueue }} busy={locked}
        canRetry={Boolean(record)} onRetry={(file) => onUpload([file])} />)}
    </ul>}
    {pending.length > 0 && record && <div><Button icon={ImagePlus} tone="outline" disabled={locked} onClick={() => onUpload(pending)}>
      Upload pending files
    </Button></div>}
    {queue.length > 0 && !record && <p className="muted">Save the draft to upload these files.</p>}
    {!editor && !removal && <FormError error={failure} />}
    {uploaded.length > 0 && <ul className="evidence-list" aria-label="Uploaded files">{uploaded.map((item) =>
      <li key={item.id} className="evidence-row">
        {thumb(item)}
        <div className="stack compact-stack">
          <strong>{item.title || names[item.kind]}</strong>
          {item.caption && <p className="muted">{item.caption}</p>}
          <div className="actions">
            <Badge tone="success"><Check aria-hidden="true" />{correction ? originalIds.has(item.id) ? 'Existing evidence' : 'New evidence' : 'Uploaded'}</Badge>
            {item.is_cover && <small className="muted">Cover photo</small>}
          </div>
          <div className="actions">
            <Button href={item.url} target="_blank" rel="noopener noreferrer" tone="ghost">Open file</Button>
            <RowActions label={`Actions for ${item.title || names[item.kind]}`}>{(close) => <>
              <button type="button" className="menu-item" disabled={locked} onClick={() => { close(); openEditor(item) }}>
                <Pencil aria-hidden="true" />Edit or replace file
              </button>
              {item.kind === 'photo' && !item.is_cover && <button type="button" className="menu-item" disabled={locked}
                onClick={() => { close(); change(item, { is_cover: true }) }}><Star aria-hidden="true" />Use as cover</button>}
              <button type="button" className="menu-item" disabled={locked} onClick={() => { close(); setFailure(null); setRemoval(item) }}>
                <Trash2 aria-hidden="true" />Remove file
              </button>
            </>}</RowActions>
          </div>
        </div>
      </li>)}</ul>}
    {removedExisting > 0 && <small className="muted">{removedExisting} existing {removedExisting === 1 ? 'file removed' : 'files removed'} from this correction draft.</small>}
    {editor && <BottomSheet title={`Edit ${names[editor.asset.kind].toLowerCase()}`} onClose={closeEditor} busy={busy}>
      <form className="stack" onSubmit={(event) => { event.preventDefault(); if (editingDirty) change(editor.asset, editor.fields, editor.file) }}>
        <FormError error={failure} />
        {disabled && <Button tone="outline" disabled={busy} onClick={onRecover}>Refresh saved draft</Button>}
        {!editorAvailable && <p>This attachment was already removed from the draft.</p>}
        <fieldset className="stack" disabled={locked || !editorAvailable}>
          <Input label="Title" maxLength={150} value={editor.fields.title} error={fieldError(failure, 'title')}
            onChange={(event) => setEditor((current) => ({ ...current, fields: { ...current.fields, title: event.target.value } }))} />
          <Input label="Caption (optional)" maxLength={500} value={editor.fields.caption} error={fieldError(failure, 'caption')}
            onChange={(event) => setEditor((current) => ({ ...current, fields: { ...current.fields, caption: event.target.value } }))} />
          <Input label="Display order" type="number" min={0} max={2147483647} required
            value={editor.fields.display_order} error={fieldError(failure, 'display_order')}
            onChange={(event) => setEditor((current) => ({ ...current, fields: { ...current.fields, display_order: event.target.value } }))} />
          <FileUpload label="Replacement file (optional)" accept={accepted[editor.asset.kind]} error={fieldError(failure, 'file')}
            onFiles={([file]) => setEditor((current) => ({ ...current, file }))} />
        </fieldset>
        {editor.file?.size > maxBytes && <p className="activity-warning-text">Choose a replacement of 2 MB or less.</p>}
        {editor.file && editor.asset.kind === 'photo' && <div className="evidence-edit-preview"><LocalPhoto file={editor.file} /></div>}
        {progress != null && <UploadProgress value={progress}>{progress === 100 ? 'Checking file…' : `${progress}% uploaded`}</UploadProgress>}
        <FormActions><Button type="submit" busy={busy} disabled={disabled || !editorAvailable || !editingDirty || editor.file?.size > maxBytes}>Save file changes</Button>
          <Button tone="secondary" disabled={busy} onClick={closeEditor}>Cancel</Button></FormActions>
      </form>
    </BottomSheet>}
    {removal && <ConfirmDialog title={`Remove ${removal.title || names[removal.kind]}?`}
      description={correction ? 'This removes the file from the correction draft. The submitted version keeps its evidence.' : 'This removes the file from the draft.'}
      destructive confirmLabel="Remove file" onConfirm={removeFile} onClose={() => setRemoval(null)} busy={busy} disabled={disabled || !removalAvailable}>
      <FormError error={failure} />
      {disabled && <Button tone="outline" disabled={busy} onClick={onRecover}>Refresh saved draft</Button>}
      {!removalAvailable && <p>This attachment was already removed from the draft.</p>}
    </ConfirmDialog>}
  </section>
}

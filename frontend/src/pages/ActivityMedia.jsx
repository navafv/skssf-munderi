import { ImagePlus, Pencil, Star, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormError } from '../components/AuthForm'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, FileUpload, ImagePreview, Input, SectionHeader } from '../components/ui'
import { apiRequest, apiUpload } from '../lib/api'
import { activityPath } from '../components/ActivityParts'
import { useSubmission } from '../lib/useSubmission'

const order = (rows) => [...rows].sort((a, b) => a.display_order - b.display_order || a.id - b.id)

function QueuedPhoto({ file }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return <ImagePreview src={url} alt={file.name} />
}

export function ActivityMediaEditor({ activity, onChange, onBusy, onDirty, disabled, correction = false }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [queue, setQueue] = useState([])
  const [editor, setEditor] = useState(null)
  const [remove, setRemove] = useState(null)
  const [failure, setFailure] = useState(null)
  const [progress, setProgress] = useState(null)
  const [fileKey, setFileKey] = useState(0)
  const path = activityPath(activity.id, 'files/')
  const member = (id) => `${path}${correction ? 'correction' : 'draft'}/${id}/`

  useEffect(() => { onBusy(busy); return () => onBusy(false) }, [busy, onBusy])
  useEffect(() => {
    onDirty(Boolean(queue.length || editor?.replacement || editor?.changed))
    return () => onDirty(false)
  }, [queue.length, editor, onDirty])

  function append(files, kind) {
    const slots = Math.max(0, 30 - queue.length)
    const next = files.slice(0, slots).map((file) => ({ key: crypto.randomUUID(), file, kind }))
    setQueue((current) => [...current, ...next])
    setFileKey((key) => key + 1)
    setFailure(files.length > slots ? new Error('The upload queue holds up to 30 files. Upload or remove queued files before adding more.') : null)
  }

  function replaceRow(rows, asset) {
    const next = rows.filter((item) => item.id !== asset.id)
      .map((item) => asset.is_cover ? { ...item, is_cover: false } : item)
    return order([...next, asset])
  }

  function upload() {
    if (!queue.length) return
    submit(async () => {
      let version = activity.version
      let rows = activity.media
      let completed = 0
      setFailure(null)
      for (const item of queue) {
        const body = new FormData()
        body.set('file', item.file)
        body.set('kind', item.kind)
        body.set('title', item.file.name.replace(/\.[^.]+$/u, '').slice(0, 150))
        body.set('version', version)
        setProgress({ completed, total: queue.length, value: 0, name: item.file.name })
        try {
          const result = await apiUpload(path + (correction ? '?draft=correction' : ''), body, {
            onProgress: (value) => setProgress({ completed, total: queue.length, value, name: item.file.name }),
          })
          rows = replaceRow(rows, result.asset)
          version = result.version
          completed += 1
        } catch (error) {
          setFailure(error)
          break
        }
      }
      if (completed) {
        setQueue(queue.slice(completed))
        onChange(rows, version)
        toast({ message: `${completed} file${completed === 1 ? '' : 's'} uploaded.` })
      }
      setProgress(null)
    })
  }

  function update(item, fields, file) {
    submit(async () => {
      setFailure(null)
      const url = member(item.id)
      const values = { version: activity.version, ...fields }
      try {
        let result
        if (file) {
          const body = new FormData()
          for (const [key, value] of Object.entries(values)) body.set(key, value)
          body.set('file', file)
          setProgress({ name: file.name, completed: 0, total: 1, value: 0 })
          result = await apiUpload(url, body, { method: 'PATCH',
            onProgress: (value) => setProgress({ name: file.name, completed: 0, total: 1, value }) })
        } else {
          result = await apiRequest(url, { method: 'PATCH', body: values })
        }
        onChange(replaceRow(activity.media, result.asset), result.version)
        setEditor(null)
        toast({ message: 'Media updated.' })
      } catch (error) { setFailure(error) }
      finally { setProgress(null) }
    })
  }

  function deleteFile() {
    submit(async () => {
      setFailure(null)
      try {
        const result = await apiRequest(member(remove.id), { method: 'DELETE', body: { version: activity.version } })
        onChange(activity.media.filter((item) => item.id !== remove.id), result.version)
        setRemove(null)
        toast({ message: 'File removed.' })
      } catch (error) { setFailure(error) }
    })
  }

  const locked = busy || disabled
  return <Card className="stack">
    <SectionHeader title="Photos and supporting documents" description="Photos are resized and stripped of metadata. Supporting files use static PDF." />
    <FormError error={failure} />
    <div className="form-grid">
      <FileUpload key={`gallery-${fileKey}`} label="Choose photos" multiple disabled={locked} accept="image/png,image/jpeg,image/webp"
        onFiles={(files) => append(files, 'photo')} />
      <FileUpload key={`camera-${fileKey}`} label="Take a photo" capture="environment" disabled={locked} accept="image/*"
        onFiles={(files) => append(files, 'photo')} />
      <FileUpload key={`pdf-${fileKey}`} label="Choose supporting PDFs" multiple disabled={locked} accept="application/pdf,.pdf"
        onFiles={(files) => append(files, 'document')} />
    </div>
    {progress && <div role="status">
      <p>{progress.completed + 1} of {progress.total} · {progress.name} · {progress.value === 100 ? 'Validating file…' : `${progress.value}%`}</p>
      <progress max="100" value={progress.value} aria-label="File upload progress" />
    </div>}
    {queue.length > 0 && <>
      <div className="event-cards">{queue.map((item) => <Card key={item.key} className="stack">
        {item.kind === 'photo' && <QueuedPhoto file={item.file} />}
        <p className="preserve-lines">{item.file.name}</p>
        <Button tone="quiet" icon={Trash2} disabled={locked} onClick={() => setQueue((rows) => rows.filter((row) => row.key !== item.key))}>Remove pending file</Button>
      </Card>)}</div>
      <div><Button icon={ImagePlus} busy={busy} disabled={disabled} onClick={upload}>Upload selected files</Button></div>
    </>}
    {activity.media.length > 0 && <div className="event-cards">{activity.media.map((item) => <Card key={item.id} className="stack">
      {item.kind === 'photo' && <ImagePreview src={item.thumbnail || item.url} alt={item.caption || item.title || 'Activity photograph'} />}
      <SectionHeader title={item.title || (item.kind === 'photo' ? 'Activity photo' : 'Supporting PDF')}
        description={item.caption} actions={item.is_cover && <Badge tone="success">Cover</Badge>} />
      <div className="actions">
        <Button href={item.url} target="_blank" rel="noopener noreferrer" tone="quiet">Open file</Button>
        {item.kind === 'photo' && !item.is_cover && <Button tone="quiet" disabled={locked} icon={Star}
          onClick={() => update(item, { is_cover: true })}>Use as cover</Button>}
        <Button tone="quiet" disabled={locked} icon={Pencil}
          onClick={() => setEditor({ item, title: item.title, caption: item.caption, display_order: item.display_order })}>Edit</Button>
        <Button tone="quiet" disabled={locked} icon={Trash2} onClick={() => setRemove(item)}>Remove</Button>
      </div>
    </Card>)}</div>}
    {editor && <Card className="stack">
      <SectionHeader title="Edit file details" />
      <div className="form-grid">
        {['title', 'caption', 'display_order'].map((field) => <Input key={field} label={{ title: 'Title', caption: 'Caption', display_order: 'Display order' }[field]}
          value={editor[field]} type={field === 'display_order' ? 'number' : 'text'} min={field === 'display_order' ? 0 : undefined}
          maxLength={field === 'caption' ? 500 : 150} disabled={locked}
          onChange={(event) => setEditor((current) => ({ ...current, [field]: event.target.value, changed: true }))} />)}
        <FileUpload label="Replacement file (optional)" disabled={locked}
          accept={editor.item.kind === 'photo' ? 'image/png,image/jpeg,image/webp' : 'application/pdf,.pdf'}
          onFiles={([file]) => setEditor((current) => ({ ...current, replacement: file }))} />
      </div>
      {editor.replacement && editor.item.kind === 'photo' && <QueuedPhoto file={editor.replacement} />}
      <div className="actions">
        <Button busy={busy} disabled={disabled || !editor.changed && !editor.replacement} onClick={() => update(editor.item, {
          title: editor.title, caption: editor.caption, display_order: editor.display_order,
        }, editor.replacement)}>Save file changes</Button>
        <Button tone="secondary" disabled={locked} onClick={() => setEditor(null)}>Cancel</Button>
      </div>
    </Card>}
    {remove && <ConfirmDialog title="Remove file?" description="This removes the attachment from the draft." destructive
      confirmLabel="Remove file" onConfirm={deleteFile} onClose={() => setRemove(null)} busy={busy}>
      <FormError error={failure} />
    </ConfirmDialog>}
  </Card>
}

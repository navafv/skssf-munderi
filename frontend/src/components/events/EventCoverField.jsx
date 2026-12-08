import { useEffect, useState } from 'react'
import { Button, FileUpload, ImagePreview, UploadProgress } from '../ui'
import { fieldError } from '../AuthForm'

export function EventCoverField({ cover, file, remove, onFile, onRemove, disabled, progress, error }) {
  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const src = preview || (!remove && (cover?.thumbnail || cover?.url))
  return <div className="stack compact-stack">
    {src && <div className="event-form-cover"><ImagePreview src={src} alt={file ? 'Selected cover preview' : cover?.caption || 'Current event cover'} contain /></div>}
    <FileUpload label={cover && !remove ? 'Replace cover (optional)' : 'Cover image (optional)'}
      accept="image/jpeg,image/png,image/webp" hint="JPEG, PNG or WebP. Up to 2 MB and 2048 × 2048 pixels."
      error={fieldError(error, 'file')} {...{ disabled }} onFiles={([image], input) => { if (image) onFile(image); input.value = '' }} />
    {file && <p className="muted">{file.name}</p>}
    <div className="actions">
      {file && <Button tone="ghost" disabled={disabled} onClick={() => onFile(null)}>Clear selection</Button>}
      {cover && !file && <Button tone="ghost" disabled={disabled} onClick={() => onRemove(!remove)}>
        {remove ? 'Keep current cover' : 'Remove cover on save'}
      </Button>}
    </div>
    {remove && <p className="muted">The cover will be removed when you save.</p>}
    {progress != null && <UploadProgress value={progress} label="Cover upload progress">{progress === 100 ? 'Validating cover…' : `Uploading · ${progress}%`}</UploadProgress>}
  </div>
}

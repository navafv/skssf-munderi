import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Image, Maximize2 } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../overlays'
import { Button } from './actions'
import { FormField } from './forms'
import { InformationRow } from './layout'

export function Avatar({ name, src }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const initials = name?.trim().split(/\s+/u).slice(0, 2).map((part) => Array.from(part)[0]).join('').toLocaleUpperCase()
  return <span className="avatar" aria-hidden="true">{src && src !== failedSrc ? <img src={src} alt="" loading="lazy" decoding="async"
    onError={() => setFailedSrc(src)} /> : initials || '?'}</span>
}

export function ImagePreview({ src, alt, contain = false }) {
  const [failedSrc, setFailedSrc] = useState(null)
  return <div className={`image-preview ${contain ? 'image-preview--contain' : ''}`}>
    {src && src !== failedSrc ? <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} />
      : <><Image aria-hidden="true" /><span>{alt ? `Image unavailable: ${alt}` : 'Image unavailable'}</span></>}
  </div>
}

export function FileUpload({ label = 'Attachment', hint, error, onFiles, required, id, ...props }) {
  return <FormField {...{ label, hint, error, required, id }}>
    {(attrs) => <input {...props} {...attrs} className="input file-field" type="file" required={required}
      onChange={(event) => onFiles?.(Array.from(event.target.files ?? []), event.currentTarget)} />}
  </FormField>
}

function ImageViewer({ photo, close, carousel }) {
  return <Modal title={photo.alt || 'Activity photograph'} onClose={close} wide actions={<>
    {carousel && <>
      <Button icon={ChevronLeft} tone="outline" onClick={carousel.previous} disabled={carousel.index === 0}>Previous</Button>
      <Button icon={ChevronRight} tone="outline" onClick={carousel.next} disabled={carousel.index === carousel.count - 1}>Next</Button>
    </>}
    <Button href={photo.fullSize} target="_blank" rel="noopener noreferrer" tone="outline" icon={ExternalLink}>Open original</Button>
  </>}>
    <figure className="stack compact-stack">
      {carousel && <small role="status">Photo {carousel.index + 1} of {carousel.count}</small>}
      <ImagePreview src={photo.fullSize} alt={photo.alt} contain />
      {photo.caption && <figcaption className="muted">{photo.caption}</figcaption>}
    </figure>
  </Modal>
}

export function PhotoGallery({ photos, label = 'Photo gallery', navigation = false }) {
  const [viewing, setViewing] = useState(null)
  const available = photos.filter((item) => item.fullSize)
  const index = available.findIndex((item) => item.id === viewing)
  const photo = available[index]
  const carousel = navigation && available.length > 1 ? {
    index, count: available.length,
    previous: () => index > 0 && setViewing(available[index - 1].id),
    next: () => index + 1 < available.length && setViewing(available[index + 1].id),
  } : null
  return <>
    <ul className="gallery" aria-label={label}>
      {photos.map(({ id, src, alt, caption, fullSize, fullSizeLabel, photoActions }) => <li key={id}><figure>
        <ImagePreview {...{ src, alt }} />{caption && <figcaption>{caption}</figcaption>}
        {(fullSize || photoActions) && <div className="actions">
          {fullSize && <Button onClick={() => setViewing(id)} tone="ghost" icon={Maximize2}
            aria-label={`${fullSizeLabel || 'View photo'}: ${alt}`}>{fullSizeLabel || 'View photo'}</Button>}
          {photoActions}
        </div>}
      </figure></li>)}
    </ul>
    {photo?.fullSize && <ImageViewer photo={photo} {...{ carousel }} close={() => setViewing(null)} />}
  </>
}

export function AttachmentList({ items, label = 'Attachments', downloadLabel = 'Download PDF' }) {
  return <ul className="information-list" aria-label={label}>{items.map((item) => <li key={item.id}>
    <InformationRow title={item.title || 'Supporting PDF'} description={item.caption} icon={FileText} actions={
      <Button href={item.url} icon={Download} tone="outline">{downloadLabel}</Button>
    } />
  </li>)}</ul>
}

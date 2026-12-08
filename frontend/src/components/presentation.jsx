import { Card, ImagePreview, SectionHeader, Stack } from './ui'

export function RecordCard({ title, description, meta, status, image, action, children }) {
  return <Card as="article" className="record-card">
    {image && <ImagePreview {...image} />}
    <Stack compact className="record-card-body">
      {meta && <div className="record-card-meta">{meta}</div>}
      <SectionHeader title={title} description={description} actions={status} />
      {children}{action}
    </Stack>
  </Card>
}

export function RecordList({ label, children }) {
  return <ul className="record-list" aria-label={label}>{children}</ul>
}

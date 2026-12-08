import { CalendarDays, Clock } from 'lucide-react'
import { Badge, Card, ImagePreview, SectionHeader, Stack } from './ui'

export function DeadlineIndicator({ dateTime, label, tone = 'neutral' }) {
  return <Badge tone={tone}><Clock aria-hidden="true" /><time dateTime={dateTime}>{label}</time></Badge>
}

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

export function EventCard({ dateTime, dateLabel, ...props }) {
  return <RecordCard {...props} meta={dateLabel && <span className="inline-icon">
    <CalendarDays aria-hidden="true" /><time dateTime={dateTime}>{dateLabel}</time>
  </span>} />
}

export function RecordList({ label, children }) {
  return <ul className="record-list" aria-label={label}>{children}</ul>
}

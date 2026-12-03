import { CalendarDays, Clock } from 'lucide-react'
import { Badge, Button, Card, DataTable, ImagePreview, SectionHeader } from './ui'

export function ActivityStatus({ label, tone }) {
  return <Badge tone={tone}>{label}</Badge>
}

export function DeadlineIndicator({ dateTime, label, tone = 'neutral' }) {
  return <Badge tone={tone}><Clock aria-hidden="true" /><time dateTime={dateTime}>{label}</time></Badge>
}

export function EventCard({ title, description, dateTime, dateLabel, status, image, action }) {
  return <Card className="record-card">
    {image && <ImagePreview {...image} />}
    <div className="stack record-card-body">
      {dateLabel && <p className="inline-icon record-card-meta"><CalendarDays aria-hidden="true" /><time dateTime={dateTime}>{dateLabel}</time></p>}
      <SectionHeader title={title} description={description} actions={status} />
      {action}
    </div>
  </Card>
}

export function PhotoGallery({ photos, label = 'Photo gallery' }) {
  return <ul className="gallery" aria-label={label}>
    {photos.map(({ id, src, alt, caption, fullSize, fullSizeLabel, photoActions }) => <li key={id}><figure>
      <ImagePreview {...{ src, alt }} />{caption && <figcaption>{caption}</figcaption>}
      {(fullSize || photoActions) && <div className="actions">
        {fullSize && <Button href={fullSize} target="_blank" rel="noopener noreferrer" tone="quiet"
          aria-label={`Open full image: ${alt}`}>{fullSizeLabel || 'Open photo'}</Button>}
        {photoActions}
      </div>}
    </figure></li>)}
  </ul>
}

const rankingColumns = [
  { key: 'rank', label: 'Rank' }, { key: 'name', label: 'Name', rowHeader: true }, { key: 'score', label: 'Score' },
]

export function RankingTable({ rows, label = 'Rankings', columns = rankingColumns }) {
  return <DataTable {...{ rows, label, columns }} />
}

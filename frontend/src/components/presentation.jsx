import { CalendarDays, Clock } from 'lucide-react'
import { Badge, Card, DataTable, ImagePreview, SectionHeader } from './ui'

export function ActivityStatus({ label, tone }) {
  return <Badge tone={tone}>{label}</Badge>
}

export function DeadlineIndicator({ dateTime, label, tone = 'neutral' }) {
  return <Badge tone={tone}><Clock aria-hidden="true" /><time dateTime={dateTime}>{label}</time></Badge>
}

export function EventCard({ title, description, dateTime, dateLabel, status, image, action }) {
  return <Card className="stack">
    {image && <ImagePreview {...image} />}
    <SectionHeader title={title} description={description} actions={status} />
    {dateLabel && <p className="inline-icon"><CalendarDays aria-hidden="true" /><time dateTime={dateTime}>{dateLabel}</time></p>}
    {action}
  </Card>
}

export function PhotoGallery({ photos, label = 'Photo gallery' }) {
  return <ul className="gallery" aria-label={label}>
    {photos.map(({ id, src, alt, caption }) => <li key={id}><figure>
      <ImagePreview {...{ src, alt }} />{caption && <figcaption>{caption}</figcaption>}
    </figure></li>)}
  </ul>
}

const rankingColumns = [
  { key: 'rank', label: 'Rank' }, { key: 'name', label: 'Name', rowHeader: true }, { key: 'score', label: 'Score' },
]

export function RankingTable({ rows, label = 'Rankings', columns = rankingColumns }) {
  return <DataTable {...{ rows, label, columns }} />
}

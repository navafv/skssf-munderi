import { ExternalLink, Instagram } from 'lucide-react'
import { SettingsDetails } from '../pages/ActivityConfigPage'
import { AccessDenied, Badge, Button, Card, EmptyState, ErrorState, InformationRow, NetworkError, SectionHeader } from './ui'
import { formatActivityTime } from '../lib/branding'
import { eventLink } from '../lib/events'

export function EventError({ error, retry }) {
  if (error.status === 403) return <AccessDenied description="Your account cannot access this information." />
  return navigator.onLine ? <ErrorState description={error.message} retry={retry} /> : <NetworkError retry={retry} />
}

function boldText(line) {
  return line.split(/(\*\*[^*]+\*\*)/gu).map((value, index) =>
    value.startsWith('**') && value.endsWith('**') ? <strong key={index}>{value.slice(2, -2)}</strong> : value)
}

export function EventText({ value }) {
  if (!value?.trim()) return null
  const blocks = []
  for (const line of value.split(/\r?\n/u)) {
    if (!line.trim()) continue
    if (/^[-*] /u.test(line)) {
      if (blocks.at(-1)?.kind !== 'list') blocks.push({ kind: 'list', items: [] })
      blocks.at(-1).items.push(line.slice(2))
    } else if (/^#{1,3} /u.test(line)) {
      blocks.push({ kind: 'heading', text: line.replace(/^#{1,3} /u, '') })
    } else {
      blocks.push({ kind: 'paragraph', text: line })
    }
  }
  return <div className="event-text">{blocks.map((block, index) => {
    if (block.kind === 'list') return <ul key={index}>{block.items.map((line, at) => <li key={at}>{boldText(line)}</li>)}</ul>
    if (block.kind === 'heading') return <h3 key={index}>{boldText(block.text)}</h3>
    return <p key={index}>{boldText(block.text)}</p>
  })}</div>
}

export function ReferenceCards({ references }) {
  if (!references.length) return <EmptyState title="No reference links" />
  return <ul className="information-list">{references.map((item, index) => {
    let url
    try {
      url = new URL(item.url)
      if (url.protocol !== 'https:' || url.username || url.password) return null
    } catch { return null }
    const instagram = item.platform === 'instagram'
    if (instagram && !['instagram.com', 'www.instagram.com', 'm.instagram.com'].includes(url.hostname)) return null
    const marker = instagram
      ? /^\/reels?\//u.test(url.pathname) ? 'Instagram Reel'
        : url.pathname.startsWith('/p/') ? 'Instagram post' : 'Instagram reference'
      : 'Website'
    return <li key={`${item.url}-${index}`}>
      <InformationRow title={item.title || (instagram ? marker : url.hostname)}
        description={[marker, url.hostname, item.description].filter(Boolean).join(' · ')}
        icon={instagram ? Instagram : ExternalLink} actions={<Button href={url.href}
          target="_blank" rel="noopener noreferrer" tone="outline">Open reference</Button>} />
    </li>
  })}</ul>
}

const updateLabels = {
  published: 'Event published', updated: 'Event details updated', deadline_extended: 'Deadline extended',
  closed: 'Event closed', cancelled: 'Event cancelled',
}

export function EventUpdateList({ updates, timezone, showEvent = false }) {
  if (!updates.length) return <p className="muted">No event updates yet.</p>
  return <ul className="event-update-list">{updates.map((update) => <li key={update.id}>
    <div className="actions">
      <strong>{updateLabels[update.type]}</strong>
      {showEvent && <Button to={eventLink(update.event_id, '', true) + '?tab=updates'} tone="quiet">{update.title}</Button>}
    </div>
    <time className="muted" dateTime={update.created_at}>{formatActivityTime(update.created_at, timezone)}</time>
    {update.previous_deadline && update.deadline && <p>
      <time dateTime={update.previous_deadline}>{formatActivityTime(update.previous_deadline, timezone)}</time>
      {' → '}<time dateTime={update.deadline}>{formatActivityTime(update.deadline, timezone)}</time>
    </p>}
  </li>)}</ul>
}

export function EventPolicies({ scoring, submission, latePolicyApplicable }) {
  const points = scoring?.settings
  const maximum = points?.eligible ? (points.mode === 'fixed' ? points.fixed_points : points.max_points) : null
  return <div className="stack">
    <Card className="stack">
      <SectionHeader title="Scoring" description={scoring?.name}
        actions={<Badge tone={maximum != null ? 'success' : 'neutral'}>{maximum != null ? `Maximum ${maximum} points` : scoring?.source === 'reviewer_award' || points?.mode === 'reviewer' ? 'Reviewer award' : 'Non-scoring'}</Badge>} />
      {points && <SettingsDetails settings={points} />}
    </Card>
    <Card className="stack">
      <SectionHeader title="Submission requirements" description={submission?.name} />
      {submission?.settings && <SettingsDetails settings={submission.settings} {...{ latePolicyApplicable }} />}
    </Card>
  </div>
}

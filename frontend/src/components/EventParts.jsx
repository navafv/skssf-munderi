import { ExternalLink, Instagram } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SettingsDetails } from '../pages/ActivityConfigPage'
import { OptionList } from './ui'
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, Pagination, SearchField, SectionHeader, Select, Skeleton } from './ui'
import { ActivityStatus, DeadlineIndicator } from './presentation'
import { formatActivityTime } from '../lib/branding'
import { availabilityLabels, deadlineStates, eventLink, eventStates, eventTones, phaseStates } from '../lib/events'
import { useData } from '../lib/useData'

export function EventError({ error, retry }) {
  return <ErrorState description={error.message} action={retry && <Button tone="secondary" onClick={retry}>Try again</Button>} />
}

export function EventStatus({ event }) {
  return <div className="actions">
    <ActivityStatus label={event.scheduled && event.status === 'published' ? 'Scheduled' : eventStates[event.status]} tone={eventTones[event.status]} />
    {event.status === 'published' && !event.scheduled && <Badge>{phaseStates[event.time_status]}</Badge>}
  </div>
}

export function Deadline({ event, countdown = false, assigned = false }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!countdown) return
    const id = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(id)
  }, [countdown])
  const lifetime = Date.parse(event.deadline_at) - now
  const state = countdown && lifetime < 0 ? 'passed' : event.deadline_status
  const inactive = ['closed', 'cancelled', 'archived'].includes(event.status)
  const availability = countdown && event.status === 'published' && !event.scheduled
    ? lifetime < 0 ? 'passed' : Date.parse(event.submission_opens_at) > now ? 'not_open' : 'open'
    : event.submission_availability
  const minutes = Math.ceil(Math.max(0, lifetime) / 60000)
  const remaining = minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ${Math.floor(minutes % 1440 / 60)}h` :
    minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`
  return <div className="actions">
    <DeadlineIndicator dateTime={event.deadline_at} label={formatActivityTime(event.deadline_at, event.timezone)}
      tone={inactive ? 'neutral' : state === 'passed' || event.approaching_deadline ? 'warning' : 'info'} />
    {assigned && <Badge tone={availability === 'open' ? 'success' : availability === 'passed' ? 'warning' : 'neutral'}>
      {availabilityLabels[availability]}
    </Badge>}
    {assigned && event.approaching_deadline && availability !== 'passed' && !countdown && <Badge tone="warning">Due within 7 days</Badge>}
    {countdown && (!assigned || !inactive && availability !== 'passed') && <span className="muted">
      {inactive ? eventStates[event.status] : state === 'passed' ? deadlineStates.passed : `${remaining} remaining`}
    </span>}
  </div>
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
  return <div className="event-cards">{references.map((item, index) => {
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
    return <Card className="stack" key={`${item.url}-${index}`}>
      <SectionHeader title={item.title || (instagram ? marker : url.hostname)} actions={<Badge>{marker}</Badge>} />
      <p className="muted">{url.hostname}</p>
      {item.description && <p>{item.description}</p>}
      <div><Button href={url.href} icon={instagram ? Instagram : ExternalLink}
        target="_blank" rel="noopener noreferrer" tone="secondary">Open reference</Button></div>
    </Card>
  })}</div>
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

const groupLabels = { cluster: 'Clusters', unit: 'Units' }

export function OrganizationPicker({ type, selection, onChange, disabled = false }) {
  const [preferred, setPreferred] = useState('cluster')
  const [search, setSearch] = useState('')
  const [parentSearch, setParentSearch] = useState('')
  const [parent, setParent] = useState('')
  const [page, setPage] = useState(1)
  const [known, setKnown] = useState({})
  const kind = type === 'both' ? preferred : type
  const key = kind + '_ids'
  const picked = selection[key]
  const parentData = useData(kind === 'unit' ? `organizations/cluster/?${new URLSearchParams({ choice: 'eligible', search: parentSearch })}` : null, { delay: parentSearch ? 250 : 0 })
  const query = new URLSearchParams({ choice: 'eligible', search, page, ...(kind === 'unit' && parent ? { cluster: parent } : {}) })
  const records = useData(`organizations/${kind}/?${query}`)
  const matches = records.data?.results ?? []

  function toggle(item, active) {
    setKnown((current) => ({ ...current, [`${kind}-${item.id}`]: item.name }))
    onChange({ ...selection, [key]: active ? [...picked, item.id] : picked.filter((id) => id !== item.id) })
  }
  return <section className="stack">
    <SectionHeader title="Select organizations" actions={<Badge>{selection.cluster_ids.length + selection.unit_ids.length} selected</Badge>} />
    <div className="form-grid">
      {type === 'both' && <Select label="Organization type" value={kind} onChange={(event) => { setPreferred(event.target.value); setPage(1) }}>
        <OptionList entries={groupLabels} />
      </Select>}
      <SearchField label={`Find ${groupLabels[kind].toLowerCase()}`} value={search} maxLength={150}
        onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Name or code" />
      {kind === 'unit' && <>
        <SearchField label="Search for a parent Cluster" value={parentSearch} maxLength={150} onChange={(event) => setParentSearch(event.target.value)} />
        <Select label="Filter Units by parent Cluster" value={parent} onChange={(event) => { setParent(event.target.value); setPage(1) }}>
          <option value="">All active Clusters</option>
          {parent && !parentData.data?.results.some((item) => String(item.id) === parent) && <option value={parent}>{known[`cluster-${parent}`] || `Cluster #${parent}`}</option>}
          {parentData.data?.results.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
      </>}
    </div>
    {parentData.error && <EventError error={parentData.error} retry={parentData.reload} />}
    {records.error && <EventError error={records.error} retry={() => page === 1 ? records.reload() : setPage(1)} />}
    {!records.data && !records.error && <Skeleton label="Loading eligible organizations…" />}
    {records.data?.count === 0 && <p className="muted">No eligible organizations match this search.</p>}
    <div className="event-picker-results">{matches.map((item) => <Checkbox key={item.id}
      label={`${item.name} (${item.code})${item.cluster__name ? ` · ${item.cluster__name}` : ''}`}
      checked={picked.includes(item.id)} disabled={disabled || (picked.length >= 2000 && !picked.includes(item.id))}
      onChange={(event) => toggle(item, event.target.checked)} />)}</div>
    {records.data?.count > 0 && <Pagination {...records.data} page={page} onChange={setPage} />}
    {Object.entries(groupLabels).map(([group, label]) => {
      const groupKey = group + '_ids'
      if (!selection[groupKey].length) return null
      return <details key={group} className="config-revision">
        <summary>{label} selected ({selection[groupKey].length})</summary>
        <div className="actions event-selected">{selection[groupKey].map((id) => {
          const name = known[`${group}-${id}`] || (kind === group ? matches.find((row) => row.id === id)?.name : '') || `${group === 'cluster' ? 'Cluster' : 'Unit'} #${id}`
          return <Button key={id} tone="secondary" disabled={disabled} onClick={() => onChange({
            ...selection, [groupKey]: selection[groupKey].filter((item) => item !== id),
          })} aria-label={`Remove ${name}`}>{name} ×</Button>
        })}</div>
      </details>
    })}
  </section>
}

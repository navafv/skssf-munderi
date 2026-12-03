import { Archive, ArrowLeft, CalendarClock, Copy, Pencil, Send } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { Deadline, EventError, EventPolicies, EventStatus, EventText, ReferenceCards } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Badge, Button, Card, EmptyState, ImagePreview, Input, PageHeader, Pagination, SectionHeader, Skeleton, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { formatActivityTime } from '../lib/branding'
import { eventLink, eventPath, targetTypes } from '../lib/events'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { ActivityTable } from './ActivityPage'
import { EventMedia } from './EventMedia'
import { EventRecipients } from './EventRecipients'

const tabs = { overview: 'Overview', guidelines: 'Guidelines', media: 'Media', references: 'References', rules: 'Rules',
  recipients: 'Recipients', history: 'History' }
const lifecycle = {
  close: ['Close event', 'The published record and recipient history will remain available.'],
  cancel: ['Cancel event', 'Cancellation is recorded in the event history.'],
  archive: ['Archive event', 'The event will remain available to Zone administrators and leave the assigned directory.'],
}

function EventOverview({ event }) {
  const time = (value) => formatActivityTime(value, event.timezone)
  const fields = [
    ['Reference code', event.reference_code], ['Wing', event.wing_name || 'General activity'], ['Category', event.category_name],
    ['Committee term', event.term_name], ['Reporting period', event.reporting_period_name],
    ['Starts', time(event.start_at)], ['Ends', time(event.end_at)], ['Submission opens', time(event.submission_opens_at)],
    ['Venue', event.venue], ['Organizer', event.organizer], ['Contact', event.contact],
  ]
  if (event.visible_at) fields.push(['Visible from', time(event.visible_at)])
  else if (event.scheduled_at) fields.push(['Scheduled visibility', time(event.scheduled_at)])
  return <div className="stack">
    {event.cover && <Card><div className="event-cover"><ImagePreview src={event.cover.url} alt={event.cover.caption || `${event.title} cover`} /></div></Card>}
    <Card className="stack">
      <SectionHeader title="Event information" />
      <dl className="detail-grid">{fields.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value || 'Unspecified'}</dd></div>)}</dl>
    </Card>
    <Card className="stack"><SectionHeader title="Description" /><EventText value={event.description} /></Card>
  </div>
}

function EventGuidelines({ event }) {
  return <section className="stack">
    {event.instructions && <Card className="stack"><SectionHeader title="Instructions" /><EventText value={event.instructions} /></Card>}
    {event.guidelines && <Card className="stack"><SectionHeader title="Participation guidelines" /><EventText value={event.guidelines} /></Card>}
    {!event.instructions && !event.guidelines && <EmptyState title="No guidelines provided" />}
  </section>
}

function EventHistory({ id }) {
  const [page, setPage] = useState(1)
  const { data, error, reload } = useData(eventPath(id, `history/?page=${page}`))
  return <Card className="stack">
    <SectionHeader title="Administrative history" />
    {error && <EventError error={error} retry={reload} />}
    {!data && !error && <Skeleton label="Loading event history…" />}
    {data?.count === 0 && <p className="muted">No administrative changes recorded.</p>}
    {data?.results.length > 0 && <><ActivityTable rows={data.results} /><Pagination {...data} {...{ page }} onChange={setPage} /></>}
  </Card>
}

export function EventDetailPage() {
  const { id } = useParams()
  return <EventDetail key={id} id={id} />
}

function EventDetail({ id }) {
  const [params] = useSearchParams()
  const selected = params.get('tab')
  const tab = Object.hasOwn(tabs, selected) ? selected : 'overview'
  const [action, setAction] = useState(null)
  const { data: event, error, reload } = useData(eventPath(id))
  if (error) return <EventError error={error} retry={reload} />
  if (!event) return <Skeleton label="Loading event…" />
  const editable = ['draft', 'published'].includes(event.status)
  const complete = () => { setAction(null); reload() }

  return <section className="stack">
    <PageHeader title={event.title} description={event.summary || event.reference_code} actions={<>
      <Button to="/events" tone="secondary" icon={ArrowLeft}>Events</Button>
      {editable && <Button to={eventLink(id, '/edit')} tone="secondary" icon={Pencil}>Edit</Button>}
      <Button tone="secondary" icon={Copy} onClick={() => setAction('duplicate')}>Duplicate</Button>
      {event.status === 'draft' && <Button icon={Send} onClick={() => setAction('publish')}>Preview & publish</Button>}
    </>} />
    <div className="actions"><EventStatus {...{ event }} /><Deadline {...{ event }} countdown />
      {event.maximum_points != null && <Badge tone="info">Maximum {event.maximum_points} points</Badge>}
    </div>
    <nav className="actions" aria-label="Event details">
      {Object.entries(tabs).map(([value, label]) => <Button key={value} to={`?tab=${value}`}
        aria-current={tab === value ? 'page' : undefined} tone={value === tab ? 'primary' : 'secondary'}>{label}</Button>)}
    </nav>
    {tab === 'overview' && <>
      <EventOverview {...{ event }} />
      {event.status !== 'archived' && <Card className="stack"><SectionHeader title="Event administration" />
        <div className="actions">
          {event.status === 'published' && <Button tone="secondary" icon={CalendarClock} onClick={() => setAction('extend')}>Extend deadline</Button>}
          {event.status === 'published' && !event.scheduled && <Button tone="secondary" onClick={() => setAction('close')}>Close event</Button>}
          {editable && <Button tone="danger" onClick={() => setAction('cancel')}>Cancel event</Button>}
          {['closed', 'cancelled'].includes(event.status) && <Button tone="danger" icon={Archive} onClick={() => setAction('archive')}>Archive event</Button>}
        </div>
      </Card>}
    </>}
    {tab === 'guidelines' && <EventGuidelines {...{ event }} />}
    {tab === 'media' && <EventMedia {...{ event }} onChange={reload} />}
    {tab === 'references' && <ReferenceCards references={event.references} />}
    {tab === 'rules' && (event.scoring_policy || event.submission_policy
      ? <EventPolicies scoring={event.scoring_policy} submission={event.submission_policy} />
      : <EmptyState title="Publication rules preview"
        description={event.status === 'draft' ? 'Review the resolved rules together with the proposed recipients.' : 'This event was never published.'}
        action={event.status === 'draft' && <Button onClick={() => setAction('publish')}>Preview recipients and rules</Button>} />)}
    {tab === 'recipients' && <EventRecipients {...{ event }} />}
    {tab === 'history' && <EventHistory id={id} />}
    {action === 'publish' ? <PublishDialog {...{ event }} onClose={() => setAction(null)} onSaved={complete} />
      : action && <EventAction key={action} {...{ event, action }} onClose={() => setAction(null)} onSaved={complete} />}
  </section>
}

function PublishDialog({ event, onClose, onSaved }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [failure, setFailure] = useState(null)
  const path = eventPath(event.id, 'publication/')
  const { data, error, reload } = useData(path)

  function publish() {
    if (!data) return
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(path, { method: 'POST', body: { token: data.token } })
        toast({ message: 'Event published and recipient assignments recorded.' }); onSaved()
      } catch (exception) {
        setFailure(exception)
        if (exception.status === 409) reload()
      }
    })
  }

  return <ConfirmDialog title={`Publish ${event.title}?`}
    description="Confirm the eligible recipients and rules. Publication creates assignments and freezes both policies."
    onConfirm={publish} confirmLabel="Publish event" {...{ onClose, busy }} disabled={!data}>
    <section className="stack">
      <FormError error={failure || error} />
      {!data && !error && <Skeleton label="Resolving recipients and rules…" />}
      {data && <>
        <p><strong>Visibility:</strong> {data.scheduled_at ? `From ${formatActivityTime(data.scheduled_at, data.timezone)}, or immediately if that time has passed.` : 'Immediately after publication.'}</p>
        <p className="muted">{targetTypes[event.target_type]} · {event.target_mode === 'all' ? 'All eligible organizations' : 'Selected organizations'}</p>
        <div className="actions"><Badge tone="success">{data.counts.cluster} Clusters</Badge><Badge tone="success">{data.counts.unit} Units</Badge></div>
        {Object.entries(data.samples).map(([kind, items]) => items.length > 0 && <section key={kind} className="stack compact-stack">
          <h3>{kind === 'cluster' ? 'Clusters' : 'Units'} ({items.length} of {data.counts[kind]} shown)</h3>
          <ul className="affected-list">{items.map((item) => <li key={item.id}>{item.name} ({item.code}){item.cluster__name ? ` · ${item.cluster__name}` : ''}</li>)}</ul>
        </section>)}
        {event.cover && <div className="organization-logo"><ImagePreview src={event.cover.thumbnail} alt={event.cover.caption || 'Event cover'} /></div>}
        <details className="config-revision"><summary>Preview event description and instructions</summary>
          <EventText value={event.description} /><EventText value={event.instructions} /><EventText value={event.guidelines} />
        </details>
        <EventPolicies scoring={data.policies.scoring} submission={data.policies.submission} />
      </>}
    </section>
  </ConfirmDialog>
}

function EventAction({ event, action, onClose, onSaved }) {
  const toast = useToast()
  const navigate = useNavigate()
  const { busy, submit } = useSubmission()
  const [failure, setFailure] = useState(null)
  const [reason, setReason] = useState('')
  const [deadline, setDeadline] = useState('')
  const [title, setTitle] = useState(`Copy of ${event.title}`.slice(0, 150))
  const [code, setCode] = useState('')
  const duplicate = action === 'duplicate'
  const extend = action === 'extend'
  const [label, description] = duplicate ? ['Duplicate event', 'Copies the event information and current media into a new draft. Review dates and recipients before publishing.']
    : extend ? ['Extend deadline', `Current deadline: ${formatActivityTime(event.deadline_at, event.timezone)} (${event.timezone}).`]
    : lifecycle[action]
  const disabled = duplicate ? !title.trim() || !/^[A-Za-z0-9_-]{1,40}$/u.test(code) : !reason.trim() || extend && !deadline

  function confirm() {
    submit(async () => {
      setFailure(null)
      const suffix = duplicate ? 'duplicate/' : extend ? 'extend-deadline/' : `lifecycle/${action}/`
      const body = duplicate ? { title, reference_code: code } : extend ? { deadline_at: deadline, reason } : { reason }
      try {
        const updated = await apiRequest(eventPath(event.id, suffix), { method: 'POST', body })
        toast({ message: duplicate ? 'Event duplicated as a draft.' : extend ? 'Deadline extended.' : 'Event lifecycle updated.' })
        onSaved()
        if (duplicate) navigate(eventLink(updated.id))
      } catch (exception) { setFailure(exception) }
    })
  }

  return <ConfirmDialog title={label} description={description} confirmLabel={label} destructive={['close', 'cancel', 'archive'].includes(action)}
    onConfirm={confirm} {...{ onClose, busy, disabled }}>
    <div className="stack">
      <FormError error={failure} />
      {duplicate ? <>
        <Input label="New event title" required value={title} maxLength={150} onChange={(event) => setTitle(event.target.value)} />
        <Input label="New reference code" required value={code} maxLength={40} onChange={(event) => setCode(event.target.value)} />
      </> : <>
        {extend && <Input label="Extended deadline" type="datetime-local" required value={deadline} onChange={(event) => setDeadline(event.target.value)} />}
        <Textarea label="Reason" required value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
      </>}
    </div>
  </ConfirmDialog>
}

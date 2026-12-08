import { Archive, CalendarClock, Copy, Pencil, Send, Users, X } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { fieldError, FormError } from '../components/AuthForm'
import { EventSubmissionAction } from '../components/ActivityParts'
import { EventError, EventPolicies, EventText, EventUpdateList, ReferenceCards } from '../components/EventParts'
import { EventParticipation } from '../components/events/EventParticipation'
import { Deadline, DeadlineTime, EventCover, EventSchedule, EventStatus, RecipientScope } from '../components/events/EventRecord'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { BackLink, Button, Card, DateTimeInput, EmptyState, Input, LinkTabs, PageHeader, Pagination, SectionHeader, Skeleton, Textarea, TextLink } from '../components/ui'
import { apiRequest } from '../lib/api'
import { eventCalendarBack, eventLink, eventPath, eventRoot, localDateTime } from '../lib/events'
import { carriedListOrigin, useEditorOrigin } from '../lib/navigation'
import { useData } from '../lib/useData'
import { useUnsaved } from '../lib/useUnsaved'
import { useSubmission } from '../lib/useSubmission'
import { ActivityTable } from './ActivityPage'
import { EventMedia, EventMediaGallery } from './EventMedia'
import { EventRecipients } from './EventRecipients'
import { SettingsDetails } from './ActivityConfigPage'

const adminTabs = { overview: 'Overview', recipients: 'Recipients', performance: 'Participation', media: 'Media', history: 'History' }
const localTabs = { overview: 'Overview', updates: 'Updates' }
const actions = {
  duplicate: ['Duplicate event', 'Copies the event information and media into a new draft. Review dates and recipients before publishing.', Copy],
  extend: ['Extend deadline', 'Eligible recipients will see the new submission deadline.', CalendarClock],
  close: ['Close event', 'Closes submissions and keeps the published record and recipient history.', CalendarClock],
  cancel: ['Cancel event', 'Stops submissions and records the cancellation in the event history.', X],
  archive: ['Archive event', 'Removes this event from assigned workspaces and preserves the record for Zone administrators.', Archive],
}

function lifecycleActions(event) {
  if (event.status === 'draft') return ['cancel', 'duplicate']
  if (event.status === 'published') return ['extend', ...(!event.scheduled ? ['close'] : []), 'cancel', 'duplicate']
  return [...(['closed', 'cancelled'].includes(event.status) ? ['archive'] : []), 'duplicate']
}

function EventOverview({ event, assigned, tabLink, origin }) {
  const details = [
    ['Event schedule', <EventSchedule {...{ event }} includeTime />],
    ['Submissions open', event.submission_opens_at && <DeadlineTime value={event.submission_opens_at} timezone={event.timezone} />],
    ['Venue', event.venue], ['Reporting year', event.reporting_year_name],
    ['Recipients', !assigned && <RecipientScope {...{ event }} />],
    ['Default points', !assigned && event.default_points], ['Maximum points', event.maximum_points],
    ['Scheduled visibility', event.scheduled && <DeadlineTime value={event.visible_at} timezone={event.timezone} /> ||
      event.status === 'draft' && event.scheduled_at && <DeadlineTime value={event.scheduled_at} timezone={event.timezone} />],
  ]
  const otherAssets = event.assets.filter(({ kind }) => kind !== 'cover')

  return <div className="event-detail-layout">
    <Card className="stack">
      <SectionHeader title="About this event" />
      <EventText value={event.description} />
      {event.references.length > 0 && <section className="stack compact-stack">
        <SectionHeader title="Links" as="h3" /><ReferenceCards references={event.references} />
      </section>}
      {assigned && otherAssets.length > 0 && <EventMediaGallery assets={otherAssets} />}
      {!assigned && <TextLink to={tabLink('media')} state={origin}>Manage event media and attachments</TextLink>}
    </Card>
    <div className="stack">
      <Card className="stack">
        <SectionHeader title="Schedule and details" />
        <Deadline {...{ event, assigned }} />
        <dl className="event-summary-list">{details.filter(([, value]) => value || value === 0)
          .map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        <p className="muted">{event.timezone}</p>
      </Card>
      <EventCover {...{ event }} />
      {(event.submission_policy || event.scoring_policy) && <details className="event-extra-details">
        <summary>Submission and points requirements</summary>
        <EventPolicies scoring={event.scoring_policy} submission={event.submission_policy} />
      </details>}
    </div>
  </div>
}

function EventHistory({ id }) {
  const [page, setPage] = useState(1)
  const { data, error, reload } = useData(`audit/?subject_type=event&subject=${id}&page=${page}`)
  return <Card className="stack">
    <SectionHeader title="Administrative history" />
    {error && <EventError error={error} retry={() => page === 1 ? reload() : setPage(1)} />}
    {!data && !error && <Skeleton label="Loading event history…" />}
    {data?.count === 0 && <p className="muted">No administrative changes recorded.</p>}
    {data?.results.length > 0 && <><ActivityTable rows={data.results} /><Pagination {...data} {...{ page }} onChange={setPage} /></>}
  </Card>
}

function AssignedUpdates({ event }) {
  const [page, setPage] = useState(1)
  const { data, error, reload } = useData(eventPath(event.id, `updates/?page=${page}`))
  return <Card className="stack">
    <SectionHeader title="Event updates" />
    {error && <EventError error={error} retry={() => page === 1 ? reload() : setPage(1)} />}
    {!data && !error && <Skeleton label="Loading event updates…" />}
    {data && <EventUpdateList updates={data.results} timezone={event.timezone} />}
    {data?.count > 0 && <Pagination {...data} {...{ page }} onChange={setPage} />}
  </Card>
}

export function EventDetailPage({ assigned = false }) {
  const { id } = useParams()
  const { key, state } = useLocation()
  return <EventDetail key={`${assigned}-${id}`} {...{ id, assigned }} review={state?.reviewPublication ? key : null} />
}

function EventDetail({ id, assigned, review }) {
  const [params] = useSearchParams()
  const { state, search, pathname, hash } = useLocation()
  const navigate = useNavigate()
  const editorOrigin = useEditorOrigin()
  const selected = params.get('tab')
  const tabs = assigned ? localTabs : adminTabs
  const legacy = ['media', 'references', 'rules'].includes(selected) ? selected : null
  const tab = Object.hasOwn(tabs, selected) ? selected : 'overview'
  const [action, setAction] = useState(null)
  const [reviewed, setReviewed] = useState(null)
  const { data: event, error, reload, refreshing } = useData(eventPath(id), { keepOnReload: true })
  if (error?.status === 404) return <EmptyState title="Event unavailable"
    description={assigned ? 'This event is unavailable to your organization.' : undefined}
    action={<Button to={eventRoot(assigned)}>Back to events</Button>} />
  if (error) return <EventError error={error} retry={reload} />
  if (!event) return <Skeleton label="Loading event…" />
  const editable = !assigned && ['draft', 'published'].includes(event.status) && !refreshing
  const draft = editable && event.status === 'draft'
  const active = action || (draft && review && review !== reviewed ? 'publish' : null)
  const closeAction = () => {
    setAction(null)
    setReviewed(review)
    if (review && state?.reviewPublication) navigate({ pathname, search, hash }, {
      replace: true, state: { ...state, reviewPublication: false }, preventScrollReset: true,
    })
  }
  const calendarBack = eventCalendarBack(params, assigned)
  const tabLink = (value) => '?' + new URLSearchParams({ ...Object.fromEntries(params), tab: value })
  const manage = !assigned && !refreshing
  const showOverview = tab === 'overview' && !legacy
  return <section className="stack event-workspace">
    <PageHeader title={event.title} description={event.wing_name || 'General activity'} secondaryActions={manage ? (close) => <>
      {event.status === 'published' && <TextLink to={tabLink('recipients')} state={carriedListOrigin(state)} onClick={close} className="menu-item"><Users aria-hidden="true" />Manage recipients</TextLink>}
      {lifecycleActions(event).map((value) => {
        const [label, , Icon] = actions[value]
        return <button type="button" className="menu-item" key={value} onClick={() => { close(); setAction(value) }}>
          <Icon aria-hidden="true" />{label}
        </button>
      })}
    </> : undefined} actions={<>
      <BackLink to={calendarBack || eventRoot(assigned)} className="desktop-back-action">{calendarBack ? 'Calendar' : 'Events'}</BackLink>
      {editable && <Button to={eventLink(id, '/edit') + search} state={editorOrigin} tone="secondary" icon={Pencil}>Edit</Button>}
      {draft && <Button icon={Send} onClick={() => setAction('publish')}>Review & publish</Button>}
    </>} />
    <div className="actions"><EventStatus {...{ event }} /></div>
    {assigned && event.activity_submission && <Card className="stack compact-stack">
      <SectionHeader title="Your assignment" /><EventSubmissionAction {...{ event }} primary />
    </Card>}
    <LinkTabs label="Event details" current={tab}
      items={Object.entries(tabs).map(([id, label]) => ({ id, label, to: tabLink(id) }))} />
    {showOverview && <EventOverview {...{ event, assigned, tabLink }} origin={carriedListOrigin(state)} />}
    {legacy === 'media' && (assigned ? <EventMediaGallery assets={event.assets} /> : <EventMedia {...{ event }} onChange={reload} />)}
    {legacy === 'references' && <ReferenceCards references={event.references} />}
    {legacy === 'rules' && ((event.scoring_policy || event.submission_policy)
      ? <EventPolicies scoring={event.scoring_policy} submission={event.submission_policy} />
      : <EmptyState title="Submission requirements" description={draft ? 'Available in the publication preview.' : 'This event was never published.'}
        action={draft && <Button onClick={() => setAction('publish')}>Preview publication</Button>} />)}
    {!assigned && tab === 'recipients' && <EventRecipients {...{ event }} onPreview={draft ? () => setAction('publish') : undefined} />}
    {!assigned && tab === 'performance' && <EventParticipation {...{ id }} targetType={event.target_type} />}
    {!assigned && tab === 'history' && <EventHistory {...{ id }} />}
    {assigned && tab === 'updates' && <AssignedUpdates {...{ event }} />}
    {draft && active === 'publish' && <PublishEvent {...{ event }} onClose={closeAction} onSaved={() => { closeAction(); reload() }} />}
    {manage && active && active !== 'publish' && lifecycleActions(event).includes(active) && <EventAction {...{ event }} action={active}
      onClose={closeAction} onSaved={(duplicate) => { closeAction(); if (!duplicate) reload() }} />}
  </section>
}

function PublishEvent({ event, onClose, onSaved }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [failure, setFailure] = useState(null)
  const path = eventPath(event.id, 'actions/')
  const { data, error, reload } = useData(path)

  function publish() {
    if (!data) return
    submit(async () => {
      setFailure(null)
      try {
        const published = await apiRequest(path, { method: 'POST', body: { action: 'publish', token: data.token } })
        toast({ message: published.scheduled ? 'Publication scheduled. Recipients will see the event at the scheduled time.' : 'Event published.' })
        onSaved()
      } catch (exception) {
        setFailure(exception)
        if (exception.status === 409) reload()
      }
    })
  }

  return <ConfirmDialog title={`Publish ${event.title}?`} description="Review the schedule and confirm who will receive the event."
    wide onConfirm={publish} confirmLabel="Publish event" {...{ onClose, busy }} disabled={!data}>
    <div className="stack">
      <FormError error={failure} />
      {error && <EventError error={error} retry={reload} />}
      {!data && !error && <Skeleton label="Preparing publication preview…" />}
      {data && <>
        <dl className="event-summary-list">
          <div><dt>Schedule</dt><dd><EventSchedule {...{ event }} includeTime /></dd></div>
          <div><dt>Submission deadline</dt><dd><DeadlineTime value={event.deadline_at} timezone={data.timezone} /></dd></div>
          <div><dt>Visibility</dt><dd>{data.scheduled_at ? <>From <DeadlineTime value={data.scheduled_at} timezone={data.timezone} /> or immediately if that time has passed.</> : 'Immediately after publication'}</dd></div>
          {event.default_points != null && <div><dt>Default points</dt><dd>{event.default_points}</dd></div>}
          <div><dt>Recipient scope</dt><dd><RecipientScope {...{ event }} /></dd></div>
          <div><dt>Eligible recipients</dt><dd>{data.counts.cluster} Clusters · {data.counts.unit} Units</dd></div>
        </dl>
        <details className="event-extra-details">
          <summary>Review recipient names</summary>
          {Object.entries(data.samples).map(([kind, items]) => items.length > 0 && <section key={kind} className="stack compact-stack">
            <h3>{kind === 'cluster' ? 'Clusters' : 'Units'} ({items.length} of {data.counts[kind]} shown)</h3>
            <ul className="affected-list">{items.map((item) => <li key={item.id}>{item.name}{item.cluster__name ? ` · ${item.cluster__name}` : ''}</li>)}</ul>
          </section>)}
        </details>
        {data.policies.submission?.settings && <details className="event-extra-details">
          <summary>Submission requirements</summary><SettingsDetails settings={data.policies.submission.settings} />
        </details>}
        {data.policies.scoring?.settings && <details className="event-extra-details">
          <summary>Points rules</summary><SettingsDetails settings={data.policies.scoring.settings} />
        </details>}
      </>}
    </div>
  </ConfirmDialog>
}

function EventAction({ event, action, onClose, onSaved }) {
  const toast = useToast()
  const navigate = useNavigate()
  const { busy, submit } = useSubmission()
  const [failure, setFailure] = useState(null)
  const [reason, setReason] = useState('')
  const [deadline, setDeadline] = useState('')
  const originalTitle = `Copy of ${event.title}`.slice(0, 150)
  const [title, setTitle] = useState(originalTitle)
  const [saved, setSaved] = useState(false)
  const duplicate = action === 'duplicate'
  const extend = action === 'extend'
  const [label, description] = actions[action]
  const previous = localDateTime(event.deadline_at, event.timezone)
  const { confirm: discard } = useUnsaved(!saved && Boolean(reason || deadline || title !== originalTitle))
  const disabled = duplicate ? !title.trim() : !reason.trim() || (extend && (!deadline || deadline <= previous))

  function confirm() {
    if (disabled) return
    submit(async () => {
      setFailure(null)
      const body = duplicate ? { title } : extend ? { deadline_at: deadline, reason } : { reason }
      try {
        const updated = await apiRequest(eventPath(event.id, 'actions/'), { method: 'POST', body: { action, ...body } })
        toast({ message: duplicate ? 'Event duplicated as a draft.' : extend ? 'Deadline extended.' : 'Event status updated.' })
        setSaved(true)
        onSaved(duplicate)
        if (duplicate) requestAnimationFrame(() => navigate(eventLink(updated.id)))
      } catch (exception) { setFailure(exception) }
    })
  }

  return <ConfirmDialog title={label} description={description} confirmLabel={label} destructive={['close', 'cancel', 'archive'].includes(action)}
    onConfirm={confirm} onClose={() => discard(onClose)} {...{ busy, disabled }}>
    <fieldset className="stack" disabled={busy}>
      <FormError error={failure} />
      {duplicate ? <Input label="New event title" required value={title} maxLength={150} error={fieldError(failure, 'title')}
        onChange={(event) => setTitle(event.target.value)} /> : <>
        {extend && <>
          <p>Current deadline <DeadlineTime value={event.deadline_at} timezone={event.timezone} /> · {event.timezone}</p>
          <DateTimeInput label="New deadline" required value={deadline} min={previous}
            error={fieldError(failure, 'deadline_at')} onChange={(event) => setDeadline(event.target.value)} />
          {deadline && deadline <= previous && <p className="event-field-error">Choose a deadline after the current deadline.</p>}
        </>}
        <Textarea label="Reason" required value={reason} maxLength={500} error={fieldError(failure, 'reason')}
          onChange={(event) => setReason(event.target.value)} />
      </>}
    </fieldset>
  </ConfirmDialog>
}

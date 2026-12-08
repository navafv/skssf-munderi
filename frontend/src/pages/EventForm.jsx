import { Send } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { fieldError, FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { EventCoverField } from '../components/events/EventCoverField'
import { DeadlineTime } from '../components/events/EventRecord'
import { RecipientSelector } from '../components/events/RecipientSelector'
import { ReferenceFields } from '../components/ReferenceFields'
import { RichTextField } from '../components/RichTextField'
import { useToast } from '../components/Toast'
import { Alert, BackLink, Button, Card, DateTimeInput, FormActions, FormSection, Input, PageContainer, PageHeader, Radio, SectionHeader, Skeleton } from '../components/ui'
import { apiRequest, apiUpload } from '../lib/api'
import { useBranding } from '../lib/branding'
import { eventLink, eventPath, localDateTime, targetTypes } from '../lib/events'
import { editorReturn, returnToList } from '../lib/navigation'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const dateFields = ['start_at', 'end_at', 'deadline_at', 'scheduled_at']
const descriptionFields = ['description', 'venue', 'references']
const basicFields = ['title', 'wing', 'default_points', ...dateFields]

function initialDraft(event, timezone) {
  const dates = Object.fromEntries(dateFields.map((key) => [key, localDateTime(event?.[key], timezone)]))
  if (event?.end_at === event?.start_at) dates.end_at = ''
  return {
    title: event?.title ?? '', venue: event?.venue ?? '', description: event?.description ?? '',
    ...dates, wing: String(event?.wing ?? ''), default_points: event?.default_points ?? '',
    references: event?.references ?? [], target_type: event?.target_type ?? 'both', target_mode: event?.target_mode ?? 'all',
    cluster_ids: event?.cluster_ids ?? [], unit_ids: event?.unit_ids ?? [],
  }
}

function eventPayload(draft, baseline, existing, frozen) {
  const fields = frozen ? descriptionFields : [...descriptionFields, ...basicFields]
  const changed = (key) => !existing || JSON.stringify(draft[key]) !== JSON.stringify(baseline[key])
  const body = Object.fromEntries(fields.filter(changed).map((key) => [key, basicFields.includes(key) && key !== 'title' ? draft[key] || null : draft[key]]))
  if (!frozen) {
    const ordered = (ids) => [...new Set(ids)].sort((left, right) => left - right)
    const audience = (source) => ({
      target_type: source.target_type, target_mode: source.target_mode,
      cluster_ids: source.target_mode === 'selected' && source.target_type !== 'unit' ? ordered(source.cluster_ids) : [],
      unit_ids: source.target_mode === 'selected' && source.target_type !== 'cluster' ? ordered(source.unit_ids) : [],
    })
    const scope = audience(draft)
    if (!existing || JSON.stringify(scope) !== JSON.stringify(audience(baseline))) Object.assign(body, scope)
  }
  return body
}

export function EventFormPage() {
  const { id } = useParams()
  const { timezone } = useBranding()
  const { data, error, reload } = useData(id ? eventPath(id) : null)
  if (error) return <EventError {...{ error }} retry={reload} />
  if (id && !data) return <Skeleton label="Loading event form…" />
  if (data && !['draft', 'published'].includes(data.status)) return <Alert tone="warning">This event is read-only.
    <Button to={eventLink(id)} tone="ghost">Back to event</Button></Alert>
  return <EventForm key={id || 'new'} event={data} {...{ timezone }} />
}

function EventDateFields({ draft, update, timezone, failure, existing }) {
  return <section className="event-form-section stack">
    <SectionHeader title="Schedule and submission" description={`All times use ${timezone}.`} />
    <div className="form-grid">
      <DateTimeInput label="Event start" required name="start_at" value={draft.start_at}
        error={fieldError(failure, 'start_at')} onChange={(event) => update('start_at', event.target.value)} />
      <DateTimeInput label="Event end (optional)" name="end_at" value={draft.end_at} min={draft.start_at || undefined}
        error={fieldError(failure, 'end_at')} onChange={(event) => update('end_at', event.target.value)} />
      <DateTimeInput label="Submission deadline" required name="deadline_at" value={draft.deadline_at}
        min={draft.end_at || draft.start_at || undefined} error={fieldError(failure, 'deadline_at')}
        onChange={(event) => update('deadline_at', event.target.value)} />
      <DateTimeInput label="Scheduled publication (optional)" name="scheduled_at" value={draft.scheduled_at}
        max={draft.deadline_at || undefined} error={fieldError(failure, 'scheduled_at')}
        hint="Leave blank for immediate visibility after publishing."
        onChange={(event) => update('scheduled_at', event.target.value)} />
    </div>
    <p className="muted">{existing?.submission_opens_at
      ? <>Saved submission opening <DeadlineTime value={existing.submission_opens_at} {...{ timezone }} />.</>
      : 'The portal sets the submission opening time.'}</p>
  </section>
}

function EventAudience({ draft, update, setDraft, failure, busy }) {
  return <section className="event-form-section stack">
    <SectionHeader title="Target organizations" />
    <FormSection legend="Organization types" className="event-radio-group">
      {Object.entries(targetTypes).map(([type, label]) => <Radio key={type} name="target_type" label={label}
        checked={draft.target_type === type} onChange={() => update('target_type', type)} />)}
    </FormSection>
    <FormSection legend="Audience" className="event-radio-group">
      <Radio name="target_mode" label="All eligible organizations" checked={draft.target_mode === 'all'} onChange={() => update('target_mode', 'all')} />
      <Radio name="target_mode" label="Selected organizations" checked={draft.target_mode === 'selected'} onChange={() => update('target_mode', 'selected')} />
    </FormSection>
    {draft.target_mode === 'all' ? <p className="muted">Publication will assign every eligible organization of the selected types.</p>
      : <RecipientSelector type={draft.target_type} selection={draft} disabled={busy}
        onChange={({ cluster_ids, unit_ids }) => setDraft((current) => ({ ...current, cluster_ids, unit_ids }))} />}
    {['target_type', 'target_mode', 'organizations', 'cluster_ids', 'unit_ids', 'clusters', 'units'].map((key) => {
      const message = fieldError(failure, key)
      return message ? <p className="event-field-error" key={key}>{message}</p> : null
    })}
  </section>
}

function EventForm({ event, timezone }) {
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const { state, search } = location
  const { busy, submit } = useSubmission()
  const [record, setRecord] = useState(event)
  const [baseline, setBaseline] = useState(() => initialDraft(event, timezone))
  const [draft, setDraft] = useState(baseline)
  const [failure, setFailure] = useState(null)
  const [coverFailure, setCoverFailure] = useState(null)
  const [file, setFile] = useState(null)
  const [remove, setRemove] = useState(false)
  const [progress, setProgress] = useState(null)
  const [destination, setDestination] = useState(null)
  const frozen = event?.status === 'published'
  const body = eventPayload(draft, baseline, record, frozen)
  const dirty = !destination && Boolean(file || remove || Object.keys(eventPayload(draft, baseline, true, frozen)).length)
  useUnsaved(dirty)
  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const cancel = event && !state?.directlyFromList ? eventLink(event.id) + search : returnToList(location, '/events')
  const readyToSave = !record || dirty
  useEffect(() => {
    if (!destination) return
    const detail = eventLink(destination.id)
    if (!destination.preview && editorReturn(state, detail)) navigate(-1)
    else navigate(detail + search, { replace: true, state: { ...state, portalEditor: undefined, reviewPublication: destination.preview } })
  }, [destination, navigate, search, state])

  function save(eventSubmit) {
    eventSubmit.preventDefault()
    if (destination) return
    const preview = !frozen && eventSubmit.nativeEvent.submitter?.value === 'publish'
    if (!preview && !readyToSave) return
    submit(async () => {
      setFailure(null); setCoverFailure(null)
      let persisted = record
      try {
        if (Object.keys(body).length) {
          persisted = await apiRequest(record ? eventPath(record.id) : 'events/', { method: record ? 'PATCH' : 'POST', body })
          setRecord(persisted)
          setBaseline(draft)
        }
      } catch (error) { setFailure(error); return }
      try {
        const path = eventPath(persisted.id, 'files/')
        if (file) {
          const payload = new FormData()
          payload.set('file', file)
          if (!persisted.cover) payload.set('kind', 'cover')
          setProgress(0)
          await apiUpload(persisted.cover ? path + persisted.cover.id + '/' : path, payload,
            { method: persisted.cover ? 'PATCH' : 'POST', onProgress: setProgress })
        } else if (remove && persisted.cover) {
          await apiRequest(path + persisted.cover.id + '/', { method: 'DELETE' })
        }
        toast({ message: frozen ? 'Event changes saved.' : 'Draft saved.' })
        setDestination({ id: persisted.id, preview })
      } catch (error) { setCoverFailure(error) }
      finally { setProgress(null) }
    })
  }

  return <PageContainer as="section" width="form" className="stack">
    <PageHeader title={event ? 'Edit event' : 'New event'} description={event?.title} />
    <form className="stack" onSubmit={save}>
      <FormError error={failure} />
      {frozen && <Alert>Published dates and recipient scope are fixed. Use event details to extend the deadline or manage assignments.</Alert>}
      <Card className="event-form-sheet">
        <fieldset className="stack" disabled={busy || Boolean(destination)}>
          <section className="event-form-section stack">
            <SectionHeader title="Event information" />
            {!frozen && <>
              <Input label="Event title" name="title" value={draft.title} required maxLength={150} error={fieldError(failure, 'title')}
                onChange={(event) => update('title', event.target.value)} />
              <ActivityChoice label="Wing" name="wing" value={draft.wing} endpoint="wings/" queryParams={{ choice: '1', status: 'active' }}
                paginated fallbackLabel={event?.wing_name} emptyLabel="General activity" error={fieldError(failure, 'wing')} onChange={(id) => update('wing', id)} />
            </>}
            <RichTextField label="Description" value={draft.description} required maxLength={12000}
              error={fieldError(failure, 'description')} onChange={(event) => update('description', event.target.value)} />
          </section>
          {!frozen && <><EventDateFields {...{ draft, update, timezone, failure }} existing={event} />
            <EventAudience {...{ draft, update, setDraft, failure, busy }} /></>}
          <section className="event-form-section stack">
            <SectionHeader title="Optional details" />
            <div className="form-grid">
              <Input label="Venue" name="venue" maxLength={180} value={draft.venue} error={fieldError(failure, 'venue')}
                onChange={(event) => update('venue', event.target.value)} />
              {!frozen && <Input label="Default points" name="default_points" type="number" min={0} step="0.01"
                value={draft.default_points} error={fieldError(failure, 'default_points')}
                onChange={(event) => update('default_points', event.target.value)} />}
            </div>
            {coverFailure && <Alert tone="warning">Event information is saved. Retry the cover change or clear it to continue.</Alert>}
            <FormError error={coverFailure} />
            <EventCoverField cover={record?.cover} {...{ file, remove, progress }} disabled={busy} error={coverFailure}
              onFile={(image) => { setFile(image); setRemove(false); setCoverFailure(null) }}
              onRemove={(selected) => { setRemove(selected); setCoverFailure(null) }} />
            <ReferenceFields embedded references={draft.references} onChange={(value) => update('references', value)} />
          </section>
        </fieldset>
      </Card>
      <FormActions sticky>
        <Button type="submit" name="intent" value="save" busy={busy} disabled={!readyToSave || Boolean(destination)}>{frozen ? 'Save changes' : 'Save draft'}</Button>
        {!frozen && <Button type="submit" name="intent" value="publish" tone="secondary" icon={Send} disabled={busy || Boolean(destination)}>Review & publish</Button>}
        <BackLink to={cancel} disabled={busy || Boolean(destination)}>Cancel</BackLink>
      </FormActions>
    </form>
  </PageContainer>
}

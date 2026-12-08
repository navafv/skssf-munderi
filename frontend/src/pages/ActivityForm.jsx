import { Eye } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { activityLink, activityPath } from '../components/ActivityParts'
import { CorrectionNotice } from '../components/activities/ActivityReport'
import { FinalSubmission } from '../components/activities/FinalSubmission'
import { fieldError, FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { DeadlineTime, EventSchedule } from '../components/events/EventRecord'
import { ReferenceFields } from '../components/ReferenceFields'
import { RichTextField } from '../components/RichTextField'
import { useToast } from '../components/Toast'
import { Alert, BackLink, Button, Card, DateInput, FormActions, Input, PageContainer, PageHeader, SectionHeader, Skeleton, TextLink } from '../components/ui'
import { apiRequest } from '../lib/api'
import { useBranding } from '../lib/branding'
import { eventLink, eventPath, localDate } from '../lib/events'
import { editorReturn } from '../lib/navigation'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { ActivityMediaEditor, uploadEvidence } from './ActivityMedia'

const eventDefaults = ['title', 'venue', 'start_date', 'end_date']
const optionalFields = ['end_date', 'venue', 'participant_count', 'references']
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

function comparable(value) {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) return value.map(({ platform, url = '', title = '', description = '' }) =>
    [platform, url.trim(), title.trim(), description.trim()])
  return value
}

function fieldsFor(record, event) {
  const start = event ? localDate(event.start_at, event.timezone) : ''
  const end = event ? localDate(event.end_at, event.timezone) : ''
  return {
    title: record?.title ?? event?.title ?? '',
    wing: String(record?.wing ?? event?.wing ?? ''),
    report: record?.report ?? '',
    start_date: record ? record.start_date ?? '' : start,
    end_date: record ? record.end_date ?? '' : (event && (start !== end || event.submission_policy?.source !== 'standard') ? end : ''),
    venue: record?.venue ?? event?.venue ?? '',
    participant_count: record?.participant_count == null ? '' : String(record.participant_count),
    references: record?.references ?? [],
  }
}

function draftPayload(fields, baseline, record, event, lockedWing) {
  const edits = Object.fromEntries(Object.entries(fields).filter(([key, value]) =>
    key === 'wing' && lockedWing ? false : record ? !same(baseline[key], value) : !event || !eventDefaults.includes(key) || !same(baseline[key], value),
  ).map(([key, value]) => [key,
    ['wing', 'start_date', 'end_date', 'participant_count'].includes(key) && value === '' ? null : value]))
  if (record) edits.version = record.version
  else if (event) edits.event_id = event.id
  return edits
}

function AssignedEventSummary({ event, record }) {
  if (!event && !record?.event) return null
  const title = event?.title || record.event_title
  const id = event?.id || record.event
  const wing = event?.wing_name || record?.wing_name || 'General activity'
  const year = event?.reporting_year_name || record?.reporting_year_name
  return <Card className="stack compact-stack">
    <SectionHeader title="Assigned event" />
    <p><TextLink to={eventLink(id, '', true)}>{title}</TextLink></p>
    <p className="muted">{[wing, year].filter(Boolean).join(' · ')}</p>
    {event && <dl className="activity-facts">
      <div><dt>Event dates</dt><dd><EventSchedule {...{ event }} /></dd></div>
      <div><dt>Submission deadline</dt><dd><DeadlineTime value={event.deadline_at} timezone={event.timezone} /></dd></div>
    </dl>}
  </Card>
}

export function ActivityFormPage({ correction = false }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const eventId = id ? null : params.get('event')
  const source = useData(eventId ? eventPath(eventId) : null)
  const result = useData(id ? activityPath(id, correction ? '?draft=correction' : '') : null)
  for (const value of [source, result]) {
    if (value.error) return <EventError error={value.error} retry={value.reload} />
  }
  if ((eventId && !source.data) || (id && !result.data)) return <Skeleton label="Loading activity form…" />
  const event = source.data
  const activity = result.data
  const progress = event?.activity_submission
  if (progress?.id) return <Navigate to={activityLink(progress.id, false, progress.status === 'draft' && progress.can_prepare ? '/edit' : '')} replace />
  if (event && !progress?.can_prepare) return <Alert tone="warning">
    <p>{progress?.reason || 'This assignment is unavailable for reporting.'}</p>
    <Button tone="ghost" to={eventLink(event.id, '', true)}>Back to event</Button>
  </Alert>
  if (activity && (activity.status !== 'draft' || !activity.window?.can_prepare)) return <Alert tone="warning">
    <p>{activity.window?.reason || 'This report is read-only.'}</p>
    <Button tone="ghost" to={activityLink(id)}>View activity</Button>
  </Alert>
  return <ActivityForm key={correction ? `correction-${id}` : id || eventId || 'independent'} initial={activity} {...{ event, correction }} />
}

function ActivityForm({ initial, event, correction }) {
  const formId = useId()
  const errorRef = useRef(null)
  const uploadController = useRef(null)
  const { timezone } = useBranding()
  const navigate = useNavigate()
  const { state } = useLocation()
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [record, setRecord] = useState(initial)
  const [baseline, setBaseline] = useState(() => fieldsFor(initial, event))
  const [fields, setFields] = useState(baseline)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(null)
  const [unconfirmedCreate, setUnconfirmedCreate] = useState(false)
  const [queue, setQueue] = useState([])
  const [originalIds] = useState(() => new Set(initial?.media?.map(({ id }) => id)))
  const [preview, setPreview] = useState(false)
  const [destination, setDestination] = useState(null)
  const assigned = Boolean(event || record?.activity_type === 'assigned')
  const eventInfo = useData(!event && !correction && record?.event && record.window?.can_prepare ? eventPath(record.event) : null)
  const assignment = event || eventInfo.data
  const policy = record?.submission_policy || assignment?.submission_policy
  const settings = policy?.settings
  const editable = !record || (record.status === 'draft' && record.window?.can_prepare)
  const dirty = !same(fields, baseline)
  const blocked = !editable || Boolean(conflict || unconfirmedCreate || destination)
  const locked = busy || blocked
  const unsaved = !destination && (dirty || queue.length > 0)
  const detail = record ? activityLink(record.id) : null
  const mode = correction ? '?draft=correction' : ''
  const update = (key, value) => setFields((current) => ({ ...current, [key]: value }))
  useUnsaved(unsaved)
  useEffect(() => {
    const controller = new AbortController()
    uploadController.current = controller
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!destination) return
    if (editorReturn(state, destination)) navigate(-1)
    else navigate(destination, { replace: true, state })
  }, [destination, navigate, state])
  useEffect(() => { if (error && !conflict) errorRef.current?.focus() }, [error, conflict])

  async function upload(current, files) {
    if (!files.length) return true
    const result = await uploadEvidence(current, correction, files, setQueue, setRecord, setConflict, uploadController.current?.signal)
    if (uploadController.current?.signal.aborted) return false
    if (result.uploaded) toast({ message: `${result.uploaded} ${result.uploaded === 1 ? 'file uploaded' : 'files uploaded'}.` })
    return result.complete
  }

  function refresh() {
    if (!record) return
    submit(async () => {
      setError(null)
      try {
        const newest = await apiRequest(activityPath(record.id, mode))
        const next = fieldsFor(newest, null)
        // Rebase only untouched inputs. Keep the user's changes and queued files.
        setFields(Object.fromEntries(Object.entries(fields).map(([key, value]) =>
          [key, same(value, baseline[key]) ? next[key] : value])))
        setRecord(newest)
        setBaseline(next)
        setConflict(null)
        toast({ message: 'Latest draft loaded. Review your changes before saving.' })
      } catch (failure) { setError(failure); setConflict(failure) }
    })
  }

  function save(eventSubmit) {
    eventSubmit.preventDefault()
    if (locked) return
    const reviewing = eventSubmit.nativeEvent.submitter?.value === 'preview'
    submit(async () => {
      setError(null)
      let current = record
      if (!record || dirty) {
        const body = draftPayload(fields, baseline, record, event, assigned || correction)
        try {
          current = await apiRequest(record ? activityPath(record.id, mode) : 'activities/', {
            method: record ? 'PATCH' : 'POST', body,
          })
        } catch (failure) {
          setError(failure)
          if (record && (failure.status === 409 || !failure.status || failure.status >= 500)) setConflict(failure)
          if (!record && !event && (!failure.status || failure.status >= 500)) setUnconfirmedCreate(true)
          return
        }
        setRecord(current)
        const next = fieldsFor(current, null)
        const existingAssigned = !record && event && (current.status !== 'draft' || !current.window?.can_prepare ||
          Object.keys(fields).some((key) => !same(fields[key], baseline[key]) && !same(comparable(next[key]), comparable(fields[key]))))
        setBaseline(next)
        if (existingAssigned) {
          setError(new Error('The saved event report differs from this form. Compare it with your changes before continuing.'))
          if (current.status === 'draft') setFields(Object.fromEntries(Object.entries(fields).map(([key, value]) =>
            [key, same(value, baseline[key]) ? next[key] : value])))
          return
        }
        setFields(next)
        toast({ message: correction ? 'Correction draft saved.' : 'Draft saved.' })
      }
      const pending = queue.filter(({ state }) => state === 'pending')
      const complete = await upload(current, pending)
      if (!complete || queue.some(({ state }) => state === 'failed')) return
      if (reviewing) setPreview(true)
      else if (!initial) setDestination(activityLink(current.id, false, '/edit'))
    })
  }

  const title = correction ? 'Edit correction' : record ? 'Edit activity draft' : assigned ? 'New event report' : 'New independent activity'
  const saveEnabled = !record || dirty || queue.some(({ state }) => state === 'pending')
  const failedFiles = queue.some(({ state }) => state === 'failed')
  const optionalError = optionalFields.some((key) => fieldError(error, key))
  const requiredEvidence = [
    settings?.require_photos || settings?.min_photos > 0 ? `${Math.max(1, settings.min_photos || 0)} photo(s)` : null,
    settings?.require_documents ? 'supporting PDF' : null, settings?.require_instagram ? 'Instagram link' : null,
  ].filter(Boolean)
  return <PageContainer as="section" width="form" className="stack activity-workspace">
    <PageHeader title={title} description={record && 'Draft'} actions={<BackLink to={detail || (event ? eventLink(event.id, '', true) : '/my-activities')} />} />
    {!assigned && !record && <TextLink to="/assigned-events?view=pending_submission">Report an assigned event instead</TextLink>}
    {correction && <CorrectionNotice remarks={record.correction_remarks} deadline={record.correction_deadline}
      timezone={record.timezone || timezone} reason={record.window?.reason} />}
    {assigned && <AssignedEventSummary event={assignment} {...{ record }} />}
    {!assignment && eventInfo.error && <p className="muted">Current event details are unavailable. The submission preview checks the assignment window.</p>}
    {!correction && (record?.window?.reason || event?.activity_submission?.reason) && <Alert tone="warning">
      {record?.window?.reason || event.activity_submission.reason}
    </Alert>}
    {unconfirmedCreate && <Alert tone="warning">The portal did not confirm draft creation. Check My Activities before creating another draft.
      <Button tone="outline" to="/my-activities?status=draft">Check saved drafts</Button></Alert>}
    {conflict && <Alert tone="warning"><p>Refresh the saved draft and check its evidence before retrying.</p>
      <Button tone="outline" disabled={busy} onClick={refresh}>Refresh draft</Button></Alert>}
    {record && !editable && <Alert tone="warning">Editing is unavailable for this activity.
      <Button to={detail} tone="ghost">View activity</Button></Alert>}
    {error && <div tabIndex={-1} ref={errorRef}><FormError error={error} /></div>}
    <Card className="activity-form-sheet">
      <form id={formId} onSubmit={save} onInvalidCapture={(event) => {
        const section = event.target.closest('details')
        if (section) section.open = true
      }}>
        <fieldset disabled={locked}>
          <section className="activity-form-section stack">
            <SectionHeader title="Activity information" description="Save an incomplete draft or complete the fields needed for submission." />
            <Input label="Activity title" value={fields.title} maxLength={150} hint={settings?.require_title === false ? undefined : 'Required for submission'}
              error={fieldError(error, 'title')} onChange={(event) => update('title', event.target.value)} />
            <DateInput label="Activity date" value={fields.start_date} hint={settings?.require_activity_date === false ? undefined : 'Required for submission'}
              error={fieldError(error, 'start_date')} onChange={(event) => update('start_date', event.target.value)} />
            {!assigned && !correction && <ActivityChoice name="wing" label="Wing" endpoint="wings/" queryParams={{ choice: '1', status: 'active' }}
              paginated value={fields.wing} fallbackLabel={record?.wing_name} emptyLabel="General activity"
              error={fieldError(error, 'wing')} onChange={(id) => update('wing', id)} />}
            {correction && !assigned && <p className="muted">{record.wing_name || 'General activity'}{record.reporting_year_name && ` · ${record.reporting_year_name}`}</p>}
          </section>
          <section className="activity-form-section stack">
            <SectionHeader title="Activity report" />
            <RichTextField label="What happened?" value={fields.report} maxLength={16000}
              error={fieldError(error, 'report')} onChange={(event) => update('report', event.target.value)} />
          </section>
          <details className="activity-form-section activity-optional" open={optionalError || undefined}>
            <summary>Venue, participants, end date and links</summary>
            <div className="stack">
              <div className="form-grid">
                <DateInput label="End date (optional)" value={fields.end_date} min={fields.start_date || undefined}
                  error={fieldError(error, 'end_date')} onChange={(event) => update('end_date', event.target.value)} />
                <Input label="Venue" value={fields.venue} maxLength={180} hint={settings?.require_venue ? 'Required for submission' : 'Optional'}
                  error={fieldError(error, 'venue')} onChange={(event) => update('venue', event.target.value)} />
                <Input label="Participant count" type="number" min={0} max={2147483647} value={fields.participant_count}
                  hint={settings?.require_participant_count ? 'Required for submission' : 'Optional'} error={fieldError(error, 'participant_count')}
                  onChange={(event) => update('participant_count', event.target.value)} />
              </div>
              <ReferenceFields embedded allowIncomplete references={fields.references} onChange={(value) => update('references', value)} />
            </div>
          </details>
        </fieldset>
      </form>
      {requiredEvidence.length > 0 && <p className="activity-evidence-requirements">Required for submission · {requiredEvidence.join(', ')}</p>}
      <ActivityMediaEditor {...{ record, correction, queue, setQueue, busy, submit, originalIds }} disabled={blocked}
        settings={settings || (!assigned ? { max_photos: 10, max_attachments: 5 } : undefined)}
        onRecord={setRecord} onConflict={setConflict} onRecover={refresh}
        onUpload={(files) => { if (!locked && record) submit(() => upload(record, files)) }} />
    </Card>
    {failedFiles && <p className="activity-warning-text" role="status">Retry or remove failed uploads before reviewing the submission.</p>}
    <FormActions sticky>
      <Button type="submit" form={formId} value="save" busy={busy} disabled={blocked || !saveEnabled}>Save draft</Button>
      <Button type="submit" form={formId} value="preview" icon={Eye} tone="secondary" disabled={locked || failedFiles}>
        {correction ? 'Review correction' : 'Review submission'}
      </Button>
      {detail && <Button to={detail} tone="ghost" disabled={busy}>View activity</Button>}
    </FormActions>
    {preview && record && <FinalSubmission id={record.id} expectedVersion={record.version} {...{ correction }}
      onClose={() => setPreview(false)} onDraftConflict={() => setConflict(new Error('The draft version changed.'))} onSaved={() => { setPreview(false); setDestination(detail) }} />}
  </PageContainer>
}

import { ArrowLeft, Eye } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { FormError } from '../components/AuthForm'
import { ActivityChoice } from '../components/ActivityChoice'
import { activityLink, activityPath, SubmissionChecklist } from '../components/ActivityParts'
import { EventError, EventText } from '../components/EventParts'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useToast } from '../components/Toast'
import { Alert, Button, Card, DateInput, Input, PageHeader, SectionHeader, Skeleton, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { eventLink, eventPath, localDate } from '../lib/events'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { ActivityMediaEditor } from './ActivityMedia'
import { ReferenceFields } from './EventForm'

const textFields = [
  ['title', 'Activity title', 150], ['venue', 'Venue', 180], ['organizer', 'Organizer', 150], ['contact', 'Contact information', 180],
]
const classification = [
  ['wing', 'Wing', 'wings'], ['category', 'Category', 'categories'],
  ['term', 'Committee term', 'terms'], ['reporting_period', 'Reporting period', 'periods'],
]

function fieldsFor(record, event, options) {
  const source = record || event || {}
  return {
    ...Object.fromEntries([...textFields, ['summary'], ['report']].map(([key]) => [key, record?.[key] ?? (key === 'title' || key === 'venue' ? event?.[key] ?? '' : '')])),
    participant_count: record?.participant_count ?? '',
    start_date: record?.start_date ?? (event && !record ? localDate(event.start_at, event.timezone) : ''),
    end_date: record?.end_date ?? (event && !record ? localDate(event.end_at, event.timezone) : ''),
    ...Object.fromEntries(classification.map(([key]) => [
      key, String(source[key] ?? (key === 'term' && !record ? options?.terms?.[0]?.id ?? '' : '')),
    ])),
    references: record?.references ?? [],
  }
}

export function ActivityFormPage({ correction = false }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const eventId = id ? null : params.get('event')
  const sourceEvent = useData(eventId ? eventPath(eventId) : null)
  const record = useData(id ? activityPath(id, correction ? 'correction/' : '') : null)
  const needsOptions = !correction && !eventId && (!id || record.data?.activity_type === 'independent')
  const options = useData(needsOptions ? 'activities/options/?editor=1' : null)
  for (const result of [sourceEvent, record, options]) {
    if (result.error) return <EventError error={result.error} retry={result.reload} />
  }
  if (eventId && !sourceEvent.data || id && !record.data || needsOptions && !options.data)
    return <Skeleton label="Loading the activity form…" />
  const event = sourceEvent.data
  const progress = event?.activity_submission
  if (progress?.id) return <Navigate to={activityLink(progress.id, false, progress.status === 'draft' && progress.can_prepare ? '/edit' : '')} replace />
  if (event && !progress?.can_prepare) return <Alert tone="warning">A report cannot be drafted for this event.
    <Button tone="quiet" to={eventLink(event.id, '', true)}>Back to event</Button></Alert>
  if (record.data && (record.data.status !== 'draft' || !record.data.window?.can_prepare))
    return <Alert tone="warning">{record.data.window?.reason || 'This report is read-only.'}
      <Button tone="quiet" to={activityLink(id)}>View activity</Button></Alert>
  return <ActivityForm key={correction ? `correction-${id}` : id || eventId || 'independent'} initialRecord={record.data} {...{ event, correction }} options={options.data} />
}

function ActivityForm({ initialRecord, event, options, correction }) {
  const { timezone } = useBranding()
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [record, setRecord] = useState(initialRecord)
  const [baseline, setBaseline] = useState(() => fieldsFor(initialRecord, event, options))
  const [fields, setFields] = useState(baseline)
  const [choices, setChoices] = useState({})
  const [error, setError] = useState(null)
  const [mediaBusy, setMediaBusy] = useState(false)
  const [mediaDirty, setMediaDirty] = useState(false)
  const [destination, setDestination] = useState(null)
  const dirty = !destination && JSON.stringify(fields) !== JSON.stringify(baseline)
  const { dialog } = useUnsaved(Boolean(dirty || mediaDirty))
  const assigned = Boolean(event || record?.activity_type === 'assigned')
  const inherited = assigned || correction
  const draftPath = correction ? 'correction/' : 'draft/'
  const preview = useData(record ? activityPath(record.id, `${correction ? "correction/" : ""}submit/?version=${record.version}`) : null)
  const update = (key, value) => setFields((current) => ({ ...current, [key]: value }))
  useEffect(() => { if (destination) navigate(destination, { replace: true }) }, [destination, navigate])

  function save(eventSubmit) {
    eventSubmit.preventDefault()
    if (destination || mediaBusy || record && !dirty) return
    submit(async () => {
      setError(null)
      const body = { ...fields, participant_count: fields.participant_count === '' ? null : fields.participant_count,
        start_date: fields.start_date || null, end_date: fields.end_date || null }
      for (const [key] of classification) {
        if (inherited || record && fields[key] === baseline[key]) delete body[key]
        else body[key] = fields[key] || null
      }
      if (record) body.version = record.version
      else if (event) body.event_id = event.id
      try {
        const saved = await apiRequest(record ? activityPath(record.id, draftPath) : 'activities/start/', {
          method: record ? 'PATCH' : 'POST', body,
        })
        setRecord(saved)
        const next = fieldsFor(saved, event, options)
        setFields(next); setBaseline(next)
        toast({ message: 'Draft saved.' })
        if (!initialRecord) setDestination(activityLink(saved.id, false, saved.status === 'draft' ? '/edit' : ''))
      } catch (failure) { setError(failure) }
    })
  }

  function changeMedia(media, version) {
    setRecord((old) => ({ ...old, media, version }))
  }

  const locked = busy || mediaBusy || Boolean(destination)
  return <section className="stack">
    <PageHeader title={correction ? 'Edit correction draft' : record ? 'Edit activity draft' : assigned ? 'Draft an event report' : 'Report an independent activity'}
      description={record?.reference_code || event?.title} actions={
        <Button to={record ? activityLink(record.id) : event ? eventLink(event.id, '', true) : '/my-activities'}
          tone="secondary" icon={ArrowLeft}>Back</Button>
      } />
    {correction && <Alert tone="warning">
      <p className="preserve-lines">{record.correction_remarks}</p>
      {record.correction_deadline && <p>Due {formatActivityTime(record.correction_deadline, record.timezone || timezone)}</p>}
    </Alert>}
    <form className="stack" onSubmit={save}>
      <FormError error={error} />
      <fieldset className="stack" disabled={locked}>
        <Card className="stack">
          <SectionHeader title="Activity information" description="You can save an incomplete draft." />
          {assigned && <Alert>Classification is inherited from {event?.title || record?.event_title}.</Alert>}
          <div className="form-grid">
            {textFields.map(([key, label, maxLength]) => <Input key={key} {...{ label, maxLength }} value={fields[key]}
              onChange={(event) => update(key, event.target.value)} />)}
            <Input label="Participant count" type="number" min={0} max={2147483647} value={fields.participant_count}
              onChange={(event) => update('participant_count', event.target.value)} />
            <DateInput label="Activity start date" value={fields.start_date} onChange={(event) => update('start_date', event.target.value)} />
            <DateInput label="Activity end date" value={fields.end_date} min={fields.start_date || undefined}
              onChange={(event) => update('end_date', event.target.value)} />
          </div>
          <Textarea label="Short summary" maxLength={500} value={fields.summary} onChange={(event) => update('summary', event.target.value)} />
          <Textarea label="Formatted activity report" maxLength={16000} value={fields.report}
            hint="Use # Heading, - list item, or **bold**." onChange={(event) => update('report', event.target.value)} />
          {fields.report && <details className="config-revision"><summary>Report formatting preview</summary><EventText value={fields.report} /></details>}
        </Card>
        {!inherited && <Card className="stack">
          <SectionHeader title="Activity classification" />
          <div className="form-grid">{classification.map(([key, label, lookup]) => <ActivityChoice key={key}
            {...{ label, lookup, options }} editor value={fields[key]} fallbackLabel={choices[key]?.name || record?.[`${key}_name`]}
            include={key === 'reporting_period' ? (item) => String(item.term_id) === fields.term : undefined}
            onChange={(id, item) => {
              setChoices((current) => ({ ...current, [key]: item, ...(key === 'term' ? { reporting_period: null } : {}) }))
              if (key === 'term') setFields((current) => ({ ...current, term: id, reporting_period: '' }))
              else update(key, id)
            }} />)}</div>
        </Card>}
        <ReferenceFields references={fields.references} allowIncomplete onChange={(value) => update('references', value)} />
      </fieldset>
      <div className="actions">
        <Button type="submit" busy={busy} disabled={locked || Boolean(record && !dirty)}>Save Draft</Button>
        {record && !dirty && !mediaBusy && !mediaDirty && <Button to={activityLink(record.id) + (correction ? '?preview=correction' : '?preview=1')} icon={Eye} tone="secondary">{correction ? "Preview correction" : "Preview final submission"}</Button>}
      </div>
    </form>
    {record ? <>
      <ActivityMediaEditor activity={record} {...{ correction }} onChange={changeMedia} onBusy={setMediaBusy} onDirty={setMediaDirty} disabled={busy} />
      <SectionHeader title="Requirements and points" description={dirty ? 'Save changes to refresh the checklist and resolved rules.' : undefined} />
      {preview.error && <EventError error={preview.error} retry={preview.reload} />}
      {!preview.data && !preview.error && <Skeleton label="Loading submission requirements…" />}
      {preview.data && <SubmissionChecklist preview={preview.data} {...{ correction }} />}
    </> : <Alert>Save the draft to attach evidence and preview the applicable requirements.</Alert>}
    {dialog}
  </section>
}

import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ActivityChoice } from '../components/ActivityChoice'
import { FormError } from '../components/AuthForm'
import { EventError, OrganizationPicker } from '../components/EventParts'
import { useToast } from '../components/Toast'
import { RichTextField } from '../components/RichTextField'
import { Alert, BackLink, Button, Card, DateTimeInput, FormActions, IconButton, Input, PageContainer, PageHeader, SectionHeader, Select, Skeleton } from '../components/ui'
import { useBranding } from '../lib/branding'
import { apiRequest } from '../lib/api'
import { eventLink, eventPath, localDateTime, targetTypes } from '../lib/events'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'
import { OptionList } from '../components/ui'

const textFields = [
  ['title', 'Event title', 150],
  ['venue', 'Venue', 180],
]
const longFields = [
  ['description', 'Description', 12000],
]
const dateFields = [
  ['start_at', 'Event starts'], ['end_at', 'Event ends (optional)'],
  ['deadline_at', 'Submission deadline'], ['scheduled_at', 'Scheduled visibility (optional)'],
]
const emptyReference = { platform: 'instagram', url: '', title: '', description: '' }

function initialDraft(event, timezone) {
  return {
    ...Object.fromEntries([...textFields, ...longFields].map(([field]) => [field, event?.[field] ?? ''])),
    ...Object.fromEntries(dateFields.map(([field]) => [field, localDateTime(event?.[field], timezone)])),
    wing: String(event?.wing ?? ''), default_points: event?.default_points ?? '',
    references: event?.references ?? [],
    target_type: event?.target_type ?? 'both', target_mode: event?.target_mode ?? 'all',
    cluster_ids: event?.cluster_ids ?? [], unit_ids: event?.unit_ids ?? [],
  }
}

export function EventFormPage() {
  const { id } = useParams()
  const { timezone } = useBranding()
  const event = useData(id ? eventPath(id) : null)
  if (event.error) return <EventError error={event.error} retry={event.reload} />
  if (id && !event.data) return <Skeleton label="Loading event form…" />
  if (event.data && !['draft', 'published'].includes(event.data.status)) {
    return <Alert tone="warning">This event is read-only. <Button to={eventLink(id)} tone="quiet">Back to event</Button></Alert>
  }
  return <EventForm key={id || 'new'} event={event.data} {...{ timezone }} />
}

function EventForm({ event, timezone }) {
  const toast = useToast()
  const navigate = useNavigate()
  const { busy, submit } = useSubmission()
  const [initial] = useState(() => initialDraft(event, timezone))
  const [draft, setDraft] = useState(initial)
  const [failure, setFailure] = useState(null)
  const [saved, setSaved] = useState(null)
  const frozen = event?.status === 'published'
  const dirty = !saved && JSON.stringify(draft) !== JSON.stringify(initial)
  const { dialog } = useUnsaved(dirty)
  const field = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  useEffect(() => { if (saved) navigate(eventLink(saved), { replace: true }) }, [saved, navigate])

  const basics = frozen ? textFields.filter(([key]) => key !== 'title') : textFields
  function save(eventSubmit) {
    eventSubmit.preventDefault()
    if (saved || event && !dirty) return
    submit(async () => {
      setFailure(null)
      const body = Object.fromEntries([...basics, ...longFields, ['references']]
        .filter(([key]) => !event || JSON.stringify(draft[key]) !== JSON.stringify(initial[key]))
        .map(([key]) => [key, draft[key]]))
      if (!frozen) {
        for (const key of ['wing', 'default_points', ...dateFields.map(([value]) => value)]) {
          if (!event || draft[key] !== initial[key]) body[key] = draft[key] || null
        }
        if (!event || draft.target_type !== initial.target_type || draft.target_mode !== initial.target_mode ||
            JSON.stringify(draft.cluster_ids) !== JSON.stringify(initial.cluster_ids) || JSON.stringify(draft.unit_ids) !== JSON.stringify(initial.unit_ids)) {
          Object.assign(body, {
            target_type: draft.target_type, target_mode: draft.target_mode,
            cluster_ids: draft.target_mode === 'selected' ? draft.cluster_ids : [],
            unit_ids: draft.target_mode === 'selected' ? draft.unit_ids : [],
          })
        }
      }
      if (!Object.keys(body).length) {
        setFailure(new Error('There are no saved-field changes.'))
        return
      }
      try {
        const record = await apiRequest(event ? eventPath(event.id) : 'events/', { method: event ? 'PATCH' : 'POST', body })
        toast({ message: event ? 'Event changes saved.' : 'Draft created. Add media or preview publication from the event detail.' })
        setSaved(record.id)
      } catch (error) { setFailure(error) }
    })
  }

  return <PageContainer as="section" width="form" className="stack">
    <PageHeader title={event ? 'Edit event' : 'Create event'} description={event?.title}
      actions={<BackLink to={event ? eventLink(event.id) : '/events'} />} />
    <form className="stack" onSubmit={save}>
      <FormError error={failure} />
      {frozen && <Alert>Event identity, calendar dates, targeting and published policy snapshots are frozen. Extend the deadline or manage recipients from event details.</Alert>}
      <fieldset className="stack" disabled={busy || Boolean(saved)}>
      <Card className="stack">
        <SectionHeader title="Event information" />
        <div className="form-grid">{basics.map(([key, label, maxLength]) =>
          <Input key={key} {...{ label, maxLength }} value={draft[key]} required={key === 'title'} onChange={(event) => field(key, event.target.value)} />)}</div>
        {longFields.map(([key, label, maxLength]) => <RichTextField key={key} {...{ label, maxLength }} value={draft[key]} required={key === 'description'}
          onChange={(event) => field(key, event.target.value)} />)}
      </Card>
      {!frozen && <>
        <Card className="stack">
          <SectionHeader title="Classification and dates" description={`Times are in ${timezone}.`} />
          <div className="form-grid">
            <ActivityChoice label="Wing" value={draft.wing} endpoint="wings/" queryParams={{ choice: '1', status: 'active' }}
              paginated fallbackLabel={event?.wing_name} emptyLabel="General activity" onChange={(id) => field('wing', id)} />
            <Input label="Default points (optional)" type="number" min="0" step="0.01"
              value={draft.default_points} onChange={(event) => field('default_points', event.target.value)} />
            {dateFields.map(([key, label]) => <DateTimeInput key={key} {...{ label }} value={draft[key]}
              min={key === 'end_at' ? draft.start_at || undefined : key === 'deadline_at' ?
                draft.end_at || draft.start_at || undefined : undefined}
              max={key === 'scheduled_at' ? draft.deadline_at || undefined : undefined}
              required={!['end_at', 'scheduled_at'].includes(key)} onChange={(event) => field(key, event.target.value)} />)}
          </div>
        </Card>
        <Card className="stack">
          <SectionHeader title="Event recipients" description="Review the eligible organization counts before publishing." />
          <div className="form-grid">
            <Select label="Eligible organization types" value={draft.target_type} onChange={(event) => {
              const value = event.target.value
              setDraft((current) => ({ ...current, target_type: value,
                cluster_ids: value === 'unit' ? [] : current.cluster_ids, unit_ids: value === 'cluster' ? [] : current.unit_ids }))
            }}><OptionList entries={targetTypes} /></Select>
            <Select label="Target mode" value={draft.target_mode} onChange={(event) => field('target_mode', event.target.value)}>
              <option value="all">All eligible organizations</option><option value="selected">Selected organizations</option>
            </Select>
          </div>
          {draft.target_mode === 'selected' && <OrganizationPicker key={draft.target_type} type={draft.target_type} selection={draft}
            onChange={(selection) => setDraft((current) => ({ ...current, cluster_ids: selection.cluster_ids, unit_ids: selection.unit_ids }))} disabled={busy} />}
        </Card>
      </>}
      <ReferenceFields references={draft.references} onChange={(value) => field('references', value)} />
      <FormActions>
        <Button type="submit" busy={busy} disabled={Boolean(saved || event && !dirty)}>{event ? 'Save changes' : 'Create draft'}</Button>
        <Button to={event ? eventLink(event.id) : '/events'} tone="secondary">Cancel</Button>
      </FormActions>
      </fieldset>
    </form>
    {dialog}
  </PageContainer>
}

export function ReferenceFields({ references, onChange, allowIncomplete = false }) {
  return <Card className="stack">
    <SectionHeader title="Reference links" description="Instagram posts and Reels open on Instagram. Other references require HTTPS."
      actions={<Button tone="secondary" icon={Plus} disabled={references.length >= 20}
        onClick={() => onChange([...references, emptyReference])}>Add link</Button>} />
    {references.map((item, index) => {
      const update = (field, value) => onChange(references.map((row, at) => at === index ? { ...row, [field]: value } : row))
      return <section key={index} className="config-revision stack">
        <SectionHeader title={`Reference ${index + 1}`} actions={<IconButton label={`Remove reference ${index + 1}`} icon={Trash2}
          onClick={() => onChange(references.filter((_, at) => index !== at))} />} />
        <div className="form-grid">
          <Select label="Platform" value={item.platform} onChange={(event) => update('platform', event.target.value)}>
            <option value="instagram">Instagram</option><option value="website">Website</option>
          </Select>
          <Input label="HTTPS URL" type="url" required={!allowIncomplete} value={item.url} maxLength={1500} onChange={(event) => update('url', event.target.value)} />
          <Input label="Link title (optional)" value={item.title ?? ''} maxLength={120} onChange={(event) => update('title', event.target.value)} />
          <Input label="Link description (optional)" value={item.description ?? ''} maxLength={240} onChange={(event) => update('description', event.target.value)} />
        </div>
      </section>
    })}
  </Card>
}

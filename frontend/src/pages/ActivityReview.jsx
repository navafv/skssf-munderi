import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ActivityContent, activityLink, activityPath, activityStates, RequirementChecks } from '../components/ActivityParts'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Button, Card, DateInput, EmptyState, Input, Pagination, SectionHeader, Skeleton, Textarea } from '../components/ui'
import { apiRequest } from '../lib/api'
import { formatActivityTime } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const actions = { start: 'Start review', approve: 'Approve and award points', reject: 'Reject', correction: 'Request correction', reverse: 'Reverse approval' }
const pointsLink = (id, zone) => (zone ? '/points' : '/my-points') + '?transaction=' + id

export function PointsBreakdown({ scoring }) {
  return <dl className="detail-grid">
    {[['Policy maximum', scoring.maximum], ['Base points', scoring.base], ['Configured late deduction', scoring.configured_deduction],
      ['Applied deduction', scoring.deduction], ['Final points', scoring.final]].filter(([, value]) => value != null).map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}

function DecisionForm({ activity, selected, setSelected, onSaved }) {
  const [initial] = useState(() => ({ remarks: '', internal_notes: '', points: activity.scoring_policy?.settings?.default_points ?? '', correction_date: '' }))
  const [form, setForm] = useState(initial)
  const [preview, setPreview] = useState(null)
  const [confirmReject, setConfirmReject] = useState(false)
  const [error, setError] = useState(null)
  const { busy, submit } = useSubmission()
  const toast = useToast()
  const { confirm, dialog } = useUnsaved(JSON.stringify(form) !== JSON.stringify(initial))
  const path = activityPath(activity.id, 'reviews/')
  const settings = activity.scoring_policy?.settings
  const set = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }))
  const required = ['reject', 'correction', 'reverse'].includes(selected)
  const needsPreview = selected === 'reverse' ||
    (selected === 'approve' && activity.scoring_policy?.source !== 'reviewer_award')
  function decisionBody() {
    const { remarks, internal_notes, correction_date, points } = form
    return {
      action: selected, version: activity.version, revision: activity.revision, remarks, internal_notes,
      ...(selected === 'correction' && correction_date ? { correction_date } : {}),
      ...(selected === 'approve' && points !== '' ? { points } : {}),
    }
  }

  function saveDecision(event) {
    event.preventDefault()
    if (selected === 'reject') { setConfirmReject(true); return }
    if (!needsPreview) { decide(); return }
    submit(async () => {
      setError(null)
      try {
        setPreview(await apiRequest(path + '?preview=1', { method: 'POST', body: decisionBody() }))
      } catch (failure) { setError(failure) }
    })
  }

  function decide() {
    submit(async () => {
      setError(null)
      try {
        await apiRequest(path, { method: 'POST', body: preview ? { token: preview.token } : decisionBody() })
        toast({ message: 'Review action recorded.' })
        onSaved()
      } catch (failure) { setError(failure) }
    })
  }
  return <Card className="stack">
    <SectionHeader title={actions[selected]} description={`Submission revision ${activity.revision}`} />
    <form className="stack" onSubmit={saveDecision}>
      {!preview && !confirmReject && <FormError error={error} />}
      <Textarea label={selected === 'correction' ? 'Required corrections (visible to the organization)' : 'Remarks (visible to the organization)'}
        required={required} value={form.remarks} maxLength={4000} onChange={set('remarks')} disabled={busy} />
      <Textarea label="Private Zone notes" value={form.internal_notes} maxLength={4000} onChange={set('internal_notes')} disabled={busy} />
      {selected === 'correction' && <DateInput label="Correction deadline (optional)" hint="The deadline ends at the close of that day in the Zone timezone."
        value={form.correction_date} onChange={set('correction_date')} disabled={busy} />}
      {selected === 'approve' && settings?.mode === 'reviewer' && <Input label="Points to award" required type="number"
        min="0" max={settings.max_points} step="0.01" value={form.points} onChange={set('points')} disabled={busy} />}
      <div className="actions"><Button type="submit" busy={busy}>{needsPreview ? 'Preview decision' : actions[selected]}</Button>
        <Button tone="secondary" disabled={busy} onClick={() => confirm(() => setSelected(null))}>Cancel</Button></div>
    </form>
    {confirmReject && <ConfirmDialog title="Reject this activity?" confirmLabel="Reject" destructive
      busy={busy} onConfirm={decide} onClose={() => { setConfirmReject(false); setError(null) }}>
      <FormError error={error} />
      <p className="preserve-lines">{form.remarks}</p>
    </ConfirmDialog>}
    {preview && <ConfirmDialog title={`Confirm ${actions[preview.action].toLowerCase()}`}
      confirmLabel={actions[preview.action]} destructive={['reject', 'reverse'].includes(preview.action)}
      busy={busy} onClose={() => { setPreview(null); setError(null) }} onConfirm={decide}>
      <div className="stack">
        <FormError error={error} />
        <p>{activity.reference_code} · Revision {preview.revision} · {activityStates[preview.status]}</p>
        {preview.remarks && <p className="preserve-lines">{preview.remarks}</p>}
        {preview.internal_notes && <p className="preserve-lines"><strong>Private Zone notes</strong> {preview.internal_notes}</p>}
        {preview.correction_deadline && <p>Correction deadline {formatActivityTime(preview.correction_deadline, preview.timezone)}</p>}
        {preview.scoring && <PointsBreakdown scoring={preview.scoring} />}
        {preview.reversed_amount !== null && <Alert tone="warning">This posts a {preview.reversed_amount} point reversal and reopens review.
          {preview.manual_adjustments > 0 && ` ${preview.manual_adjustments} linked manual adjustments can be handled separately in Points Management.`}</Alert>}
      </div>
    </ConfirmDialog>}
    {dialog}
  </Card>
}

function ReviewHistory({ activity, zone, timezone }) {
  const [page, setPage] = useState(1)
  const { data, error, reload } = useData(activityPath(activity.id, `reviews/?history=1&page=${page}`))
  return <Card className="stack">
    <SectionHeader title="Review history" />
    {error && <EventError error={error} retry={reload} />}
    {!data && !error && <Skeleton label="Loading decisions…" />}
    {data?.count === 0 && <EmptyState title="No review decisions yet" />}
    {data?.results.map((decision) => <article key={decision.id} className="stack compact-stack">
      <strong>{decision.label} · Revision {decision.revision}</strong>
      <small>{formatActivityTime(decision.created_at, timezone)}{decision.actor && ` · ${decision.actor}`}</small>
      {decision.remarks && <p className="preserve-lines">{decision.remarks}</p>}
      {decision.correction_deadline && <p>Correction deadline {formatActivityTime(decision.correction_deadline, timezone)}</p>}
      {zone && decision.internal_notes && <p className="preserve-lines"><strong>Private Zone notes</strong> {decision.internal_notes}</p>}
      {decision.scoring && <PointsBreakdown scoring={decision.scoring} />}
      {decision.transaction && <div><Button tone="quiet" to={pointsLink(decision.transaction, zone)}>View points transaction</Button></div>}
    </article>)}
    {data?.count > 0 && <Pagination {...data} page={page} onChange={setPage} />}
  </Card>
}

function RevisionHistory({ activity, zone, timezone }) {
  const [page, setPage] = useState(1)
  const [number, setNumber] = useState(activity.revision)
  const index = useData(activityPath(activity.id, `revisions/?page=${page}`))
  const detail = useData(number === activity.revision ? null : activityPath(activity.id, `revisions/${number}/`))
  return <section className="stack">
    <Card className="stack">
      <SectionHeader title="Submission revisions" />
      {index.error && <EventError error={index.error} retry={index.reload} />}
      {!index.data && !index.error && <Skeleton label="Loading revisions…" />}
      <ul className="event-deadline-list">{index.data?.results.map((item) => <li key={item.id}>
        <div><strong>Revision {item.number}{item.number === activity.revision && ' · Current'}</strong>
          <p className="muted">{formatActivityTime(item.submitted_at, timezone)}{item.submitted_by && ` · ${item.submitted_by}`}</p></div>
        <Button tone={number === item.number ? 'primary' : 'secondary'} aria-pressed={number === item.number}
          onClick={() => setNumber(item.number)}>View revision {item.number}</Button>
      </li>)}</ul>
      {index.data?.count > 0 && <Pagination {...index.data} page={page} onChange={setPage} />}
    </Card>
    {number !== activity.revision && detail.error && <EventError error={detail.error} retry={detail.reload} />}
    {number !== activity.revision && !detail.data && !detail.error && <Skeleton label="Loading revision requirements…" />}
    {detail.data && <>
      {number !== activity.revision && <>
        <SectionHeader title={`Revision ${number} · ${detail.data.title || 'Untitled activity'}`} />
        <ActivityContent activity={detail.data.activity} {...{ zone }} />
      </>}
      <RequirementChecks checks={detail.data.checks} title={`Requirements for revision ${number}`} />
    </>}
  </section>
}

export function ActivityReview({ activity, zone, timezone, onSaved }) {
  const navigate = useNavigate()
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState(null)
  const [showHistory, setShowHistory] = useState(false)
  const [showRevisions, setShowRevisions] = useState(false)
  const { busy, submit } = useSubmission()
  const { data, error: failure, reload } = useData(activityPath(activity.id, 'reviews/'))
  function openCorrection() {
    submit(async () => {
      setError(null)
      try {
        await apiRequest(activityPath(activity.id, '?draft=correction'), { method: 'POST' })
        navigate(activityLink(activity.id, false, '/correction'))
      } catch (exception) { setError(exception) }
    })
  }
  if (failure) return <EventError error={failure} retry={reload} />
  if (!data) return <Skeleton label="Loading review information…" />
  return <section className="stack">
    <Card className="stack">
      <SectionHeader title="Review and points" description={`Current submission revision ${activity.revision}`} />
      {data.latest_decision && <div className="stack compact-stack">
        <strong>{data.latest_decision.label}</strong>
        <small>{formatActivityTime(data.latest_decision.created_at, timezone)}</small>
        {data.latest_decision.remarks && <p className="preserve-lines">{data.latest_decision.remarks}</p>}
      </div>}
      {data.award && <><PointsBreakdown scoring={data.award.scoring} />
        <div><Button tone="secondary" to={pointsLink(data.award.id, zone)}>View award</Button></div></>}
      {data.correction && <Alert tone="warning">
        <strong>Corrections requested</strong>
        <p className="preserve-lines">{data.correction.remarks}</p>
        {data.correction.correction_deadline && <p>Due {formatActivityTime(data.correction.correction_deadline, timezone)}</p>}
        {data.correction.window?.reason && <p>{data.correction.window.reason}</p>}
        {!zone && data.correction.window?.can_prepare && <Button onClick={openCorrection} busy={busy}>
          {data.correction.draft ? 'Continue correction draft' : 'Start correction'}</Button>}
      </Alert>}
      <FormError error={error} />
      {zone && data.correction_unavailable_reason && <Alert tone="warning">{data.correction_unavailable_reason}</Alert>}
      <div className="actions">
        {!selected && (data.actions ?? []).map((action) =>
          <Button key={action} tone={action === 'approve' ? 'primary' : 'secondary'}
            onClick={() => setSelected(action)}>{actions[action]}</Button>)}
        <Button tone="quiet" onClick={() => setShowHistory(!showHistory)} aria-expanded={showHistory}>Review decision history</Button>
        <Button tone="quiet" onClick={() => setShowRevisions(!showRevisions)} aria-expanded={showRevisions}>Submission revisions</Button>
        <Button tone="quiet" to={(zone ? '/points' : '/my-points') + '?activity=' + activity.id}>Activity points history</Button>
      </div>
    </Card>
    {selected && <DecisionForm key={selected} {...{ activity, selected, setSelected }}
      onSaved={() => { setSelected(null); onSaved() }} />}
    {showHistory && <ReviewHistory {...{ activity, zone, timezone }} />}
    {zone && <RequirementChecks checks={activity.checks} title={`Requirements for revision ${activity.revision}`} />}
    {showRevisions && <RevisionHistory {...{ activity, zone, timezone }} />}
  </section>
}

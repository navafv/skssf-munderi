import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { activityLink, activityPath } from '../components/ActivityParts'
import { pointsLink, PointsBreakdown } from '../components/activities/ActivityHistory'
import { CorrectionNotice, RequirementChecks } from '../components/activities/ActivityReport'
import { fieldError, FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { BottomSheet } from '../components/overlays'
import { PointsAmount } from '../components/points/LedgerPresentation'
import { useToast } from '../components/Toast'
import { Alert, Button, Card, DateInput, Input, SectionHeader, Skeleton, Textarea, TextLink } from '../components/ui'
import { apiRequest } from '../lib/api'
import { formatActivityTime } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { useUnsaved } from '../lib/useUnsaved'

const actions = { start: 'Start review', approve: 'Approve and award points', reject: 'Reject activity',
  correction: 'Request correction', reverse: 'Reverse approval' }
const descriptions = {
  start: 'Marks this submission as under review.',
  approve: 'Confirm the activity and its points award. The portal records both together.',
  correction: 'The organization will receive your instructions and can submit a corrected revision.',
  reject: 'Rejection records the reason and preserves the submitted evidence. This decision awards no points.',
  reverse: 'A reversal returns the activity to review. The original transaction stays in the ledger.',
}
const requiresReason = new Set(['reject', 'correction', 'reverse'])
function takesPoints(activity) {
  const policy = activity.scoring_policy
  return policy?.source === 'reviewer_award' || (policy?.settings?.eligible && policy.settings.mode === 'reviewer')
}
const decisionValues = (activity, action) => ({
  remarks: '', internal_notes: '', correction_date: '',
  points: action === 'approve' && takesPoints(activity) ? activity.scoring_policy?.settings?.default_points ?? '' : '',
})

function DecisionSheet({ decision, activity, authorized, stale, busy, error, onChange, onConfirm, onClose, onRefresh, onUseLatest, preview, onEdit }) {
  const form = useRef(null)
  const { action, fields } = decision
  const settings = activity.scoring_policy?.settings
  const requiresPoints = action === 'approve' && takesPoints(activity)
  const needsPreview = action === 'reverse' || action === 'approve' && activity.scoring_policy?.source !== 'reviewer_award'
  const destructive = action === 'reject' || action === 'reverse'
  const pointInvalid = requiresPoints && !/^\d{1,9}(?:\.\d{1,2})?$/u.test(fields.points)
  const label = preview || !needsPreview ? actions[action] : 'Review calculated decision'
  const blocked = !authorized || stale || pointInvalid || requiresReason.has(action) && !fields.remarks.trim()
  const change = (key) => (event) => onChange(key, event.target.value)
  function confirm() {
    if (!blocked && (preview || form.current?.reportValidity())) onConfirm()
  }

  return <BottomSheet title={actions[action]} description={descriptions[action]} {...{ busy, onClose }} actions={<>
    <Button tone="secondary" disabled={busy} onClick={preview && !stale ? onEdit : onClose}>{preview && !stale ? 'Edit decision' : 'Cancel'}</Button>
    <Button tone={destructive ? 'destructive' : 'primary'} disabled={blocked} busy={busy} onClick={confirm}>{label}</Button>
  </>}>
    <div className="stack">
      <p className="muted">{activity.title || 'Untitled activity'}{activity.organization && ` · ${activity.organization.name}`}</p>
      <FormError {...{ error }} />
      {!authorized && <Alert tone="warning">This action is unavailable for the current activity. Your text remains below.</Alert>}
      {stale && <Alert tone="warning"><p>Review the latest submission before deciding. Your entries are kept.</p>
        <div className="actions">
          <Button tone="outline" disabled={busy} onClick={onRefresh}>Reload and inspect activity</Button>
          {decision.canRebase && authorized && <Button tone="secondary" disabled={busy} onClick={onUseLatest}>Use latest revision</Button>}
        </div>
      </Alert>}
      {preview && !stale ? <section className="stack compact-stack">
        <SectionHeader title={`Confirm revision ${preview.revision}`} />
        {preview.remarks && <p className="preserve-lines">{preview.remarks}</p>}
        {preview.internal_notes && <p className="preserve-lines"><strong>Private Zone notes</strong> {preview.internal_notes}</p>}
        <PointsBreakdown scoring={preview.scoring} />
        {preview.reversed_amount != null && <Alert tone="warning">The portal will post a {preview.reversed_amount} point reversal.
          {preview.manual_adjustments > 0 && ` ${preview.manual_adjustments} linked manual adjustments remain in Points Management.`}
        </Alert>}
      </section> : <form ref={form} className="stack" onSubmit={(event) => { event.preventDefault(); confirm() }}>
        <fieldset disabled={busy} className="stack">
          {requiresPoints && <Input label="Points to award" required type="number" name="points" min={0} step="0.01"
            max={settings?.max_points ?? undefined} value={fields.points} onChange={change('points')} error={fieldError(error, 'points') || (fields.points && pointInvalid ? 'Enter up to nine digits and two decimal places.' : undefined)}
            hint={settings?.default_points != null ? `Default event award · ${settings.default_points} points` : 'Enter the award as a decimal with up to two fractional digits.'} />}
          <Textarea label={action === 'correction' ? 'Changes requested' : action === 'reject' ? 'Rejection reason' : action === 'reverse' ? 'Reversal reason' : 'Remarks (optional)'}
            required={requiresReason.has(action)} maxLength={4000} value={fields.remarks} error={fieldError(error, 'remarks')}
            onChange={change('remarks')} hint="Visible to the submitting organization." />
          {action === 'correction' && <DateInput label="Correction deadline (optional)" value={fields.correction_date}
            error={fieldError(error, 'correction_date')} onChange={change('correction_date')}
            hint="The deadline ends at the close of that day in the Zone timezone." />}
          <details className="activity-disclosure" open={Boolean(fieldError(error, 'internal_notes')) || undefined}>
            <summary>Private Zone notes</summary>
            <Textarea label="Private notes (optional)" maxLength={4000} value={fields.internal_notes} error={fieldError(error, 'internal_notes')}
              onChange={change('internal_notes')} />
          </details>
        </fieldset>
      </form>}
    </div>
  </BottomSheet>
}

export function ActivityReview({ activity, zone, timezone, onRefresh }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [review, setReview] = useState(null)
  const [selected, setSelected] = useState(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(null)
  const [refreshError, setRefreshError] = useState(null)
  const [refreshNeeded, setRefreshNeeded] = useState(false)
  const [conflict, setConflict] = useState(false)
  const path = activityPath(activity.id, 'reviews/')
  const result = useData(path)
  const info = review || result.data
  const available = info?.actions ?? []
  const authorized = Boolean(zone && selected && !refreshNeeded && available.includes(selected.action))
  const stale = Boolean(selected && (conflict || selected.version !== activity.version || selected.revision !== activity.revision))
  const dirty = Boolean(selected && JSON.stringify(selected.fields) !== JSON.stringify(selected.initial))
  const { confirm: discard } = useUnsaved(dirty)

  function launch(action) {
    const initial = decisionValues(activity, action)
    setSelected({ action, initial, fields: initial, version: activity.version, revision: activity.revision, canRebase: false })
    setConflict(false); setError(null); setPreview(null); setSheetOpen(true)
  }
  function clear() {
    setSheetOpen(false); setSelected(null); setError(null); setPreview(null); setConflict(false)
  }
  async function fetchLatest() {
    setRefreshNeeded(true)
    setRefreshError(null)
    try {
      await onRefresh()
      const latest = await apiRequest(path)
      setReview(latest)
      setRefreshNeeded(false)
      return latest
    } catch (failure) { setRefreshError(failure); return null }
  }
  function inspectLatest() {
    submit(async () => {
      setError(null)
      if (await fetchLatest()) {
        setSelected((current) => current && { ...current, canRebase: true })
        setSheetOpen(false)
        setPreview(null)
      }
    })
  }
  function useLatest() {
    setSelected((current) => ({ ...current, version: activity.version, revision: activity.revision, canRebase: false }))
    setConflict(false); setError(null); setPreview(null)
  }
  function decide() {
    if (!authorized || stale) return
    submit(async () => {
      setError(null)
      const { action, version, revision, fields } = selected
      const body = { action, version, revision, remarks: fields.remarks, internal_notes: fields.internal_notes,
        ...(action === 'correction' && fields.correction_date ? { correction_date: fields.correction_date } : {}),
        ...(action === 'approve' && takesPoints(activity) && fields.points !== '' ? { points: fields.points } : {}) }
      const sign = action === 'reverse' || action === 'approve' && activity.scoring_policy?.source !== 'reviewer_award'
      try {
        if (sign && !preview) {
          setPreview(await apiRequest(path + '?preview=1', { method: 'POST', body }))
          return
        }
        await apiRequest(path, { method: 'POST', body: preview ? { token: preview.token } : body })
        clear()
        toast({ message: action === 'approve' ? 'Activity approved and points recorded.' : 'Review decision recorded.' })
        await fetchLatest()
      } catch (failure) {
        setError(failure)
        if (failure.status === 409 || !failure.status || failure.status >= 500 || (failure.status === 400 && action === 'correction' && failure.details?.detail)) {
          setConflict(true)
          setSelected((current) => current && { ...current, canRebase: false })
        }
      }
    })
  }

  function openCorrection() {
    if (zone || !info?.correction?.window?.can_prepare) return
    const target = activityLink(activity.id, false, '/correction')
    if (info.correction.draft) { navigate(target); return }
    submit(async () => {
      setError(null)
      try {
        await apiRequest(activityPath(activity.id, '?draft=correction'), { method: 'POST' })
        navigate(target)
      } catch (exception) { setError(exception) }
    })
  }

  return <section className="stack">
    {result.error && !review && <EventError error={result.error} retry={result.reload} />}
    {!info && !result.error && <Skeleton label="Loading review and points…" />}
    {refreshError && <EventError error={refreshError} retry={inspectLatest} />}
    {info && <Card className="stack activity-review-panel">
      <SectionHeader title={zone ? 'Review decision' : 'Review outcome'} />
      {info.latest_decision && <div className="stack compact-stack">
        <strong>{info.latest_decision.label}</strong>
        <time className="muted" dateTime={info.latest_decision.created_at}>{formatActivityTime(info.latest_decision.created_at, timezone)}</time>
        {info.latest_decision.remarks && <p className="preserve-lines">{info.latest_decision.remarks}</p>}
        {zone && info.latest_decision.internal_notes && <p className="preserve-lines"><strong>Private Zone notes</strong> {info.latest_decision.internal_notes}</p>}
      </div>}
      {info.award && <div className="stack compact-stack">
        {info.award.scoring?.final != null && <p className="activity-award"><strong><PointsAmount value={info.award.scoring.final} /></strong> points awarded</p>}
        <TextLink to={pointsLink(info.award.id, zone)}>View award transaction</TextLink>
      </div>}
      {info.correction && <CorrectionNotice remarks={info.correction.remarks} deadline={info.correction.correction_deadline}
        reason={info.correction.window?.reason} {...{ timezone }}>
        {!zone && !refreshNeeded && info.correction.window?.can_prepare && <Button onClick={openCorrection} busy={busy}>
          {info.correction.draft ? 'Continue correction draft' : 'Start correction'}
        </Button>}
      </CorrectionNotice>}
      {!zone && !info.latest_decision && !info.correction && <p className="muted">Awaiting a review decision.</p>}
      {!selected && <FormError {...{ error }} />}
      {zone && info.correction_unavailable_reason && <Alert tone="warning">{info.correction_unavailable_reason}</Alert>}
      {zone && !selected && !refreshNeeded && available.length > 0 && <div className="activity-decision-actions">
        {['approve', 'correction', 'reject', 'start', 'reverse'].filter((action) => available.includes(action)).map((action) =>
          <Button key={action} tone={action === 'approve' ? 'primary' : action === 'reject' ? 'destructive' : 'outline'}
            onClick={() => launch(action)} disabled={busy}>{actions[action]}</Button>)}
      </div>}
      {zone && !selected && !refreshNeeded && !available.length && <p className="muted">No review action is available for this status.</p>}
      {selected && !sheetOpen && <Alert tone="info"><p>Your decision inputs are still open. Inspect the latest evidence before continuing.</p>
        <Button tone="outline" onClick={() => setSheetOpen(true)}>Return to review decision</Button></Alert>}
      <TextLink to={`${zone ? '/points' : '/my-points'}?activity=${activity.id}`}>Activity points history</TextLink>
    </Card>}
    {zone && <RequirementChecks checks={activity.checks} title="Requirements at submission" />}
    {selected && sheetOpen && <DecisionSheet decision={selected} {...{ activity, authorized, stale, busy, error: error || refreshError, preview }}
      onChange={(key, value) => setSelected((current) => ({ ...current, fields: { ...current.fields, [key]: value } }))}
      onClose={() => discard(clear)} onRefresh={inspectLatest} onUseLatest={useLatest} onConfirm={decide}
      onEdit={() => { setError(null); setPreview(null) }} />}
  </section>
}

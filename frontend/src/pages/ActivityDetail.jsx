import { ArrowLeft, Eye, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ActivityBadges, ActivityContent, activityLink, activityPath, activityRoot, SubmissionChecklist } from '../components/ActivityParts'
import { FormError } from '../components/AuthForm'
import { EventError, EventPolicies } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, Button, PageHeader, Skeleton } from '../components/ui'
import { apiRequest } from '../lib/api'
import { formatActivityTime, useBranding } from '../lib/branding'
import { useData } from '../lib/useData'
import { useSubmission } from '../lib/useSubmission'
import { ActivityReview } from './ActivityReview'

export function ActivityDetailPage({ zone = false }) {
  const { id } = useParams()
  return <ActivityDetail key={`${zone}-${id}`} {...{ id, zone }} />
}

function ActivityDetail({ id, zone }) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { timezone } = useBranding()
  const [deleteDraft, setDeleteDraft] = useState(false)
  const [failure, setFailure] = useState(null)
  const { busy, submit } = useSubmission()
  const { data: activity, error, reload } = useData(activityPath(id))
  if (error) return <EventError error={error} retry={reload} />
  if (!activity) return <Skeleton label="Loading activity details…" />
  const draft = !zone && activity.status === 'draft'
  const correctionPreview = !zone && activity.status === 'correction_requested' && params.get('preview') === 'correction'
  const previewing = draft && params.get('preview') === '1' || correctionPreview
  const close = () => setParams({})
  const localZone = activity.timezone || timezone

  function remove() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(activityPath(id, 'draft/'), { method: 'DELETE', body: { version: activity.version } })
        toast({ message: 'Draft and its uploads removed.' })
        navigate(activityRoot(), { replace: true })
      } catch (exception) { setFailure(exception) }
    })
  }

  return <section className="stack">
    <PageHeader title={activity.title || 'Untitled activity'} description={activity.reference_code} actions={<>
      <Button to={activityRoot(zone)} tone="secondary" icon={ArrowLeft}>{zone ? 'Activity Review' : 'My Activities'}</Button>
      {draft && activity.window?.can_prepare && <Button to={activityLink(id, false, '/edit')} tone="secondary" icon={Pencil}>Edit draft</Button>}
      {draft && <><Button icon={Eye} onClick={() => setParams({ preview: '1' })}>Preview final submission</Button>
        <Button icon={Trash2} tone="quiet" onClick={() => { setDeleteDraft(true); setFailure(null) }}>Delete draft</Button></>}
    </>} />
    <ActivityBadges {...{ activity }} />
    {draft && activity.window?.reason && <Alert tone="warning">{activity.window.reason}</Alert>}
    {activity.submitted_at && <p className="muted">Submitted {formatActivityTime(activity.submitted_at, localZone)}
      {activity.submitted_deadline_at && ` · Deadline at submission: ${formatActivityTime(activity.submitted_deadline_at, localZone)}`}</p>}
    {activity.revision > 1 && <p className="muted">Revision {activity.revision} resubmitted {formatActivityTime(activity.revision_submitted_at, localZone)}</p>}
    <ActivityContent {...{ activity, zone }} showEventLink={zone || Boolean(draft && activity.window?.can_prepare)} />
    {!draft && <><EventPolicies scoring={activity.scoring_policy} submission={activity.submission_policy}
      latePolicyApplicable={activity.activity_type === 'assigned'} />
      <ActivityReview key={activity.version} {...{ activity, zone }} timezone={localZone} onSaved={reload} /></>}
    {previewing && <FinalPreview id={id} correction={correctionPreview} onClose={close} onSaved={() => { close(); reload() }} />}
    {deleteDraft && <ConfirmDialog title="Delete this draft?"
      description="The draft and its attached uploads will be removed." destructive confirmLabel="Delete draft"
      onClose={() => setDeleteDraft(false)} onConfirm={remove} busy={busy}>
      <FormError error={failure} />
    </ConfirmDialog>}
  </section>
}

function FinalPreview({ id, correction, onClose, onSaved }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [failure, setFailure] = useState(null)
  const path = activityPath(id, correction ? 'correction/submit/' : 'submit/')
  const { data, error, reload } = useData(path)
  function finalize() {
    if (!data?.token) return
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(path, { method: 'POST', body: { token: data.token, ...(correction ? {} : { version: data.activity.version }) } })
        toast({ message: correction ? 'Correction resubmitted.' : 'Activity submitted.' })
        onSaved()
      } catch (exception) {
        setFailure(exception)
        if ([400, 409].includes(exception.status)) reload()
      }
    })
  }
  return <ConfirmDialog title={correction ? "Preview corrected revision" : "Review final submission"} description="Confirm the report, evidence and requirements. A submitted report is read-only."
    onConfirm={finalize} confirmLabel={correction ? "Resubmit activity" : "Submit activity"} onClose={onClose} busy={busy} disabled={!data?.token}>
    <div className="stack">
      <FormError error={failure || error} />
      {error && <Button tone="secondary" onClick={reload}>Reload preview</Button>}
      {!data && !error && <Skeleton label="Preparing final preview…" />}
      {data && <>
        <h2>{data.activity.title || 'Untitled activity'}</h2>
        <ActivityContent activity={data.activity} />
        <SubmissionChecklist preview={data} {...{ correction }} />
      </>}
    </div>
  </ConfirmDialog>
}

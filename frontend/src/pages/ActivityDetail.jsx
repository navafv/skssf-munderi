import { Eye, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { activityLink, activityPath, activityRoot, activityTypes } from '../components/ActivityParts'
import { ActivityHistory } from '../components/activities/ActivityHistory'
import { ActivityContent } from '../components/activities/ActivityReport'
import { FinalSubmission } from '../components/activities/FinalSubmission'
import { FormError } from '../components/AuthForm'
import { EventError } from '../components/EventParts'
import { ConfirmDialog } from '../components/overlays'
import { useToast } from '../components/Toast'
import { Alert, BackLink, Button, Card, EmptyState, PageHeader, Skeleton, StatusIndicator } from '../components/ui'
import { apiRequest } from '../lib/api'
import { formatActivityTime, useBranding } from '../lib/branding'
import { returnToList, useEditorOrigin } from '../lib/navigation'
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
  const location = useLocation()
  const editorOrigin = useEditorOrigin()
  const toast = useToast()
  const { timezone } = useBranding()
  const [deleteDraft, setDeleteDraft] = useState(false)
  const [failure, setFailure] = useState(null)
  const [current, setCurrent] = useState(null)
  const { busy, submit } = useSubmission()
  const path = activityPath(id)
  const { data, error, reload } = useData(path)
  const activity = current || data
  if (error?.status === 404) return <EmptyState title="Activity unavailable"
    description="This activity is unavailable to your account." action={<Button to={activityRoot(zone)}>Back to activities</Button>} />
  if (error && !activity) return <EventError {...{ error }} retry={reload} />
  if (!activity) return <Skeleton label="Loading activity…" />
  const draft = !zone && activity.status === 'draft'
  const canPrepare = draft && activity.window?.can_prepare
  const correction = !zone && activity.status === 'correction_requested' && params.get('preview') === 'correction'
  const previewing = Boolean(canPrepare && params.get('preview') === '1' || correction)
  const editUrl = activityLink(id, false, correction ? '/correction' : '/edit')
  const closePreview = () => setParams((previous) => {
    const next = new URLSearchParams(previous)
    next.delete('preview')
    return next
  }, { replace: true, state: location.state })
  const localZone = activity.timezone || timezone
  const ownedTitle = zone && activity.organization
    ? `${activity.organization.name} · ${activity.organization.kind === 'unit' ? 'Unit' : 'Cluster'}`
    : activityTypes[activity.activity_type]

  async function refreshActivity() {
    const latest = await apiRequest(path)
    setCurrent(latest)
    return latest
  }

  function remove() {
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(path, { method: 'DELETE', body: { version: activity.version } })
        toast({ message: 'Draft and its uploads removed.' })
        const back = returnToList(location, activityRoot())
        if (location.state?.directlyFromList && back === location.state.portalList?.pathname + location.state.portalList?.search) navigate(-1)
        else navigate(back, { replace: true })
      } catch (exception) { setFailure(exception) }
    })
  }

  function afterSubmission() {
    closePreview()
    setCurrent(null)
    reload()
  }

  function latestDraft() {
    submit(async () => {
      try { await refreshActivity(); setDeleteDraft(false); setFailure(null) }
      catch (exception) { setFailure(exception) }
    })
  }

  return <section className="stack activity-workspace">
    <PageHeader title={activity.title || 'Untitled activity'} description={ownedTitle}
      actions={<><BackLink to={activityRoot(zone)} className="desktop-back-action">Activities</BackLink>
        {canPrepare && <Button to={editUrl} state={editorOrigin} icon={Pencil}>Continue draft</Button>}
        {canPrepare && <Button tone="secondary" icon={Eye} onClick={() => {
          const query = new URLSearchParams(params)
          query.set('preview', '1')
          setParams(query, { replace: true, state: location.state })
        }}>Review submission</Button>}
      </>}
      secondaryActions={draft ? (close) => <button type="button" className="menu-item"
        onClick={() => { close(); setDeleteDraft(true); setFailure(null) }}><Trash2 aria-hidden="true" />Delete draft</button> : undefined} />
    <div className="actions"><StatusIndicator status={activity.status} />
      {activity.submitted_at && <small className="muted">Submitted {formatActivityTime(activity.submitted_at, localZone)}</small>}
      {activity.is_late && <small className="activity-warning-text">Submitted late</small>}
    </div>
    {draft && activity.window?.reason && <Alert tone="warning">{activity.window.reason}</Alert>}
    {activity.submitted_deadline_at && <p className="muted">Deadline at submission · {formatActivityTime(activity.submitted_deadline_at, localZone)}</p>}
    {activity.revision > 1 && <p className="muted">Latest resubmission · {formatActivityTime(activity.revision_submitted_at, localZone)}</p>}
    <div className={draft ? 'activity-detail' : 'activity-detail activity-detail--final'}>
      {!draft && <div className="activity-detail-review"><ActivityReview {...{ activity, zone }} timezone={localZone} onRefresh={refreshActivity} /></div>}
      <Card className="activity-detail-content"><ActivityContent {...{ activity, zone }} showEventLink={zone || Boolean(canPrepare)} /></Card>
    </div>
    {!draft && <ActivityHistory {...{ activity, zone }} timezone={localZone} />}
    {previewing && <FinalSubmission {...{ id, correction }} editTo={editUrl} onClose={closePreview} onSaved={afterSubmission} />}
    {deleteDraft && <ConfirmDialog title="Delete draft?" description="The draft and its attached uploads will be removed."
      destructive busy={busy} disabled={failure?.status === 409} confirmLabel="Delete draft" onClose={() => setDeleteDraft(false)} onConfirm={remove}>
      <FormError error={failure} />
      {failure?.status === 409 && <Button tone="outline" disabled={busy} onClick={latestDraft}>Reload draft</Button>}
    </ConfirmDialog>}
  </section>
}

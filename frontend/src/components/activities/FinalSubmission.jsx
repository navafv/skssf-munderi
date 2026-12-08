import { useState } from 'react'
import { activityPath } from '../ActivityParts'
import { FormError } from '../AuthForm'
import { EventError } from '../EventParts'
import { Modal } from '../overlays'
import { useToast } from '../Toast'
import { Alert, Button, SectionHeader, Skeleton } from '../ui'
import { apiRequest } from '../../lib/api'
import { useData } from '../../lib/useData'
import { useSubmission } from '../../lib/useSubmission'
import { ActivityContent, RequirementChecks } from './ActivityReport'

export function FinalSubmission({ id, correction, expectedVersion, onClose, onSaved, onDraftConflict, editTo }) {
  const toast = useToast()
  const { busy, submit } = useSubmission()
  const [failure, setFailure] = useState(null)
  const [mustRefresh, setMustRefresh] = useState(false)
  const path = activityPath(id, correction ? 'submit/?draft=correction' : 'submit/')
  const { data, error, reload } = useData(path)
  const editLink = error?.status === 404 ? undefined : editTo
  const changed = Boolean(data && expectedVersion != null && data.activity.version !== expectedVersion)
  const ready = Boolean(data?.token && data.window.can_submit && !mustRefresh && !changed)

  function close() {
    if (changed) onDraftConflict?.()
    onClose()
  }
  function refresh() { setFailure(null); setMustRefresh(false); reload() }
  function finalize() {
    if (!ready) return
    submit(async () => {
      setFailure(null)
      try {
        await apiRequest(path, { method: 'POST', body: { token: data.token, ...(correction ? {} : { version: data.activity.version }) } })
        toast({ message: correction ? 'Corrected report resubmitted.' : 'Activity submitted.' })
        onSaved()
      } catch (error) {
        setFailure(error)
        setMustRefresh(true)
      }
    })
  }

  return <Modal title={correction ? 'Review correction' : 'Review before submitting'} wide {...{ busy }} onClose={close}
    description="Submission locks this version and its evidence. A later correction is saved as a separate revision." actions={<>
      <Button tone="secondary" to={editLink} onClick={!editLink ? close : undefined} disabled={busy}>{editLink ? 'Edit draft' : editTo ? 'Back to activity' : 'Back to draft'}</Button>
      <Button onClick={finalize} busy={busy} disabled={!ready}>{correction ? 'Confirm resubmission' : 'Confirm submission'}</Button>
    </>}>
    <div className="stack">
      <FormError error={failure} />
      {mustRefresh && <Button tone="outline" onClick={refresh}>Refresh submission preview</Button>}
      {error && <EventError {...{ error }} retry={refresh} />}
      {!data && !error && <Skeleton label="Preparing submission preview…" />}
      {data && <>
        {changed && <Alert tone="warning">This draft changed while the editor was open. Return to the draft and refresh it before submitting.</Alert>}
        {data.window.can_submit && data.window.late && <Alert tone="warning">
          {correction ? 'The original late status carries over to this revision.' : 'The portal will record this report as late.'}
        </Alert>}
        <RequirementChecks checks={data.checks} />
        <SectionHeader title={data.activity.title || 'Untitled activity'} />
        <ActivityContent activity={data.activity} />
      </>}
    </div>
  </Modal>
}

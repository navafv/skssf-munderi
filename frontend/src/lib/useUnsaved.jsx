import { useState } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'
import { ConfirmDialog } from '../components/overlays'

export function useUnsaved(dirty) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
  )
  const [pending, setPending] = useState(null)

  useBeforeUnload((event) => {
    if (!dirty) return
    event.preventDefault()
    event.returnValue = ''
  })

  function confirm(action) {
    if (dirty) setPending(() => action)
    else action()
  }

  const blocked = blocker.state === 'blocked'
  const dialog = blocked || pending ? (
    <ConfirmDialog title="Discard unsaved changes?" description="Your changes will be lost."
      confirmLabel="Discard changes" destructive
      onClose={() => { if (blocked) blocker.reset(); else setPending(null) }}
      onConfirm={() => {
        if (blocked) blocker.proceed()
        else { setPending(null); pending() }
      }} />
  ) : null
  return { confirm, dialog }
}


import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'
import { ConfirmDialog } from '../components/overlays'
import { useAuth } from './auth'

const GuardContext = createContext(null)

export function NavigationGuard({ children }) {
  const drafts = useRef(new Set())
  const skipUnload = useRef(false)
  const [pending, setPending] = useState(null)
  const { user } = useAuth()
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!user || user.must_change_password && nextLocation.pathname === '/account/password') return false
    return drafts.current.size > 0 && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search)
  })
  const blocked = blocker.state === 'blocked'

  useBeforeUnload((event) => {
    if (skipUnload.current || !drafts.current.size) return
    event.preventDefault()
    event.returnValue = ''
  })
  const register = useCallback((key) => {
    drafts.current.add(key)
    return () => drafts.current.delete(key)
  }, [])
  function confirm(operation) {
    if (blocked || pending) return
    if (!drafts.current.size) operation()
    else setPending({ operation })
  }
  function reload() {
    skipUnload.current = true
    window.location.reload()
  }
  function close() {
    if (blocked) blocker.reset()
    setPending(null)
  }
  function discard() {
    setPending(null)
    if (blocked) blocker.proceed()
    else pending?.operation()
  }

  return <GuardContext.Provider value={{ register, confirm, reload }}>
    {children}
    {user && (blocked || pending) && <ConfirmDialog title="Discard unsaved changes?"
      description="Your changes will be lost." confirmLabel="Discard changes" destructive onClose={close} onConfirm={discard} />}
  </GuardContext.Provider>
}

export function useNavigationGuard() {
  return useContext(GuardContext)
}

export function useUnsaved(dirty) {
  const guard = useNavigationGuard()
  const register = guard?.register
  const key = useRef(Symbol('draft'))
  useLayoutEffect(() => {
    if (dirty && register) return register(key.current)
  }, [dirty, register])
  // Only this editor's own changes apply to its internal cancel/replace action.
  return { confirm: (operation) => dirty ? guard.confirm(operation) : operation(), dialog: null }
}

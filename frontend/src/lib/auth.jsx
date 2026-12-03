import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { apiRequest, PASSWORD_REQUIRED, retireRequests, SESSION_INVALID } from './api'

const AuthContext = createContext(null)
const blank = { user: null, loading: false, error: '', expired: false }
const identity = (user) => user ? `${user.id}:${user.role}:${user.organization.id}` : ''

export function AuthProvider({ children }) {
  const [state, setState] = useState({ ...blank, loading: true })
  const current = useRef(null)
  const revision = useRef(0)
  const channel = useRef(null)
  const lastCheck = useRef(0)

  const accept = useCallback((user, force = false) => {
    revision.current += 1
    if (force || identity(current.current) !== identity(user)) retireRequests()
    current.current = user
    setState((previous) => previous.user && user && !previous.loading && !previous.error &&
      JSON.stringify(previous.user) === JSON.stringify(user) ? previous : { ...blank, user })
  }, [])

  const restore = useCallback(async (signal, expireOnMissing = false, seal = false) => {
    const version = ++revision.current
    lastCheck.current = Date.now()
    if (seal) {
      retireRequests()
      current.current = null
      setState({ ...blank, loading: true })
    }
    try {
      const user = await apiRequest('auth/me/', { signal, notifySession: false })
      if (version === revision.current && !signal?.aborted) accept(user)
    } catch (error) {
      if (signal?.aborted || error.name === 'AbortError' || version !== revision.current) return
      if (error.status === 401) {
        accept(null)
        if (expireOnMissing) setState({ ...blank, expired: true })
      } else if (!current.current || seal) {
        setState({ ...blank, error: navigator.onLine ? 'Unable to check your session.' : 'Reconnect to check your session.' })
      }
    } finally {
      if (!signal?.aborted && (version === revision.current || version + 1 === revision.current)) {
        delete document.documentElement.dataset.sessionRestore
      }
    }
  }, [accept])

  useEffect(() => {
    let controller = new AbortController()
    const initial = controller.signal
    queueMicrotask(() => { if (!initial.aborted) restore(initial) })
    function recheck(seal = false) {
      controller.abort()
      controller = new AbortController()
      restore(controller.signal, Boolean(current.current) && !seal, seal)
    }
    function expire() {
      const expired = Boolean(current.current)
      accept(null, true)
      setState({ ...blank, expired })
    }
    function requirePassword() {
      if (current.current) accept({ ...current.current, must_change_password: true }, true)
    }
    function visible() {
      if (!document.hidden && Date.now() - lastCheck.current > 15000) recheck()
    }
    function hide(event) {
      if (event.persisted) document.documentElement.dataset.sessionRestore = 'pending'
    }
    function show(event) {
      if (event.persisted) recheck(true)
    }
    const connection = typeof BroadcastChannel === 'function' ? new BroadcastChannel('skssf-session') : null
    channel.current = connection
    if (connection) connection.onmessage = ({ data }) => { if (data === 'changed') recheck(true) }
    window.addEventListener(SESSION_INVALID, expire)
    window.addEventListener(PASSWORD_REQUIRED, requirePassword)
    window.addEventListener('focus', visible)
    window.addEventListener('online', visible)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    document.addEventListener('visibilitychange', visible)
    return () => {
      controller.abort()
      connection?.close()
      channel.current = null
      window.removeEventListener(SESSION_INVALID, expire)
      window.removeEventListener(PASSWORD_REQUIRED, requirePassword)
      window.removeEventListener('focus', visible)
      window.removeEventListener('online', visible)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [accept, restore])

  async function signIn(credentials) {
    const user = await apiRequest('auth/login/', { method: 'POST', body: credentials, notifySession: false })
    accept(user, true)
    channel.current?.postMessage('changed')
    return user
  }

  async function signOut() {
    try {
      await apiRequest('auth/logout/', { method: 'POST', notifySession: false })
    } catch (error) {
      if (error.status !== 401) throw error
    }
    accept(null, true)
    channel.current?.postMessage('changed')
  }

  async function changePassword(passwords) {
    accept(await apiRequest('auth/password/', { method: 'POST', body: passwords }), true)
    channel.current?.postMessage('changed')
  }

  return <AuthContext.Provider value={{ ...state, restore, signIn, signOut, changePassword }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

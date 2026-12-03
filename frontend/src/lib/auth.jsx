import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { apiRequest, PASSWORD_REQUIRED, SESSION_INVALID } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, loading: true, error: '', expired: false })
  const generation = useRef(0)

  const accept = useCallback((user) => {
    generation.current += 1
    setState({ user, loading: false, error: '', expired: false })
  }, [])

  const restore = useCallback(async (signal, expireOnMissing = false) => {
    const version = ++generation.current
    try {
      const user = await apiRequest('auth/me/', { signal, notifySession: false })
      if (version === generation.current && !signal?.aborted) accept(user)
    } catch (error) {
      if (signal?.aborted || version !== generation.current) return
      if (error.status === 401) {
        setState({ user: null, loading: false, error: '', expired: expireOnMissing })
      } else {
        setState({
          user: null, loading: false,
          error: 'Unable to check your session. Please try again.',
          expired: false,
        })
      }
    }
  }, [accept])

  useEffect(() => {
    const controller = new AbortController()
    restore(controller.signal)
    function expire() {
      generation.current += 1
      setState((previous) => ({
        user: null, loading: false, error: '', expired: Boolean(previous.user) || previous.expired,
      }))
    }
    function requirePassword() {
      setState((previous) => previous.user
        ? { ...previous, user: { ...previous.user, must_change_password: true } }
        : previous)
    }
    window.addEventListener(SESSION_INVALID, expire)
    window.addEventListener(PASSWORD_REQUIRED, requirePassword)
    return () => {
      controller.abort()
      window.removeEventListener(SESSION_INVALID, expire)
      window.removeEventListener(PASSWORD_REQUIRED, requirePassword)
    }
  }, [restore])

  useEffect(() => {
    if (!state.user) return
    const controller = new AbortController()
    const onFocus = () => restore(controller.signal, true)
    window.addEventListener('focus', onFocus)
    return () => {
      controller.abort()
      window.removeEventListener('focus', onFocus)
    }
  }, [restore, state.user])

  async function signIn(credentials) {
    await apiRequest('auth/csrf/', { notifySession: false })
    const user = await apiRequest('auth/login/', { method: 'POST', body: credentials, notifySession: false })
    accept(user)
    return user
  }

  async function signOut() {
    try {
      await apiRequest('auth/logout/', { method: 'POST', notifySession: false })
    } catch (error) {
      if (error.status !== 401) throw error
    }
    accept(null)
  }

  async function changePassword(passwords) {
    accept(await apiRequest('auth/password/', { method: 'POST', body: passwords }))
  }

  return (
    <AuthContext.Provider value={{ ...state, restore, signIn, signOut, changePassword }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

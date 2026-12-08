import { Navigate, useLocation } from 'react-router'

export function resumeWorkspace(state) {
  const target = state?.returnTo
  if (!target || typeof target.pathname !== 'string' || !/^\/(?!\/)[^\\\s]*$/u.test(target.pathname) ||
    /^\/(?:$|login\/*$|account\/password\/*$)/iu.test(target.pathname)) return '/dashboard'
  return {
    pathname: target.pathname,
    search: typeof target.search === 'string' && target.search.startsWith('?') ? target.search : '',
    hash: typeof target.hash === 'string' && target.hash.startsWith('#') ? target.hash : '',
  }
}

export function WorkspaceRedirect({ to, section }) {
  const { search, hash } = useLocation()
  const query = new URLSearchParams(search)
  if (section) query.set('section', section)
  return <Navigate to={{ pathname: to, search: query.size ? '?' + query : '', hash }} replace />
}

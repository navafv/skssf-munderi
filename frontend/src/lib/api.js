export const SESSION_INVALID = 'portal:session-invalid'
export const PASSWORD_REQUIRED = 'portal:password-required'

function getCsrfToken() {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('csrftoken='))
  return cookie ? decodeURIComponent(cookie.slice('csrftoken='.length)) : null
}

export async function apiRequest(path, options = {}) {
  const url = new URL('/api/' + path.replace(/^\/+/, ''), window.location.origin)
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) {
    throw new TypeError('Expected an API path under /api/.')
  }

  const { method = 'GET', body, headers, notifySession = true, ...requestOptions } = options
  const requestHeaders = new Headers(headers)
  requestHeaders.set('Accept', 'application/json')

  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method.toUpperCase())) {
    if (!getCsrfToken()) {
      await apiRequest('auth/csrf/', { signal: requestOptions.signal, notifySession: false })
    }
    const token = getCsrfToken()
    if (token) requestHeaders.set('X-CSRFToken', token)
  }
  const multipart = body instanceof FormData
  if (body !== undefined && !multipart) requestHeaders.set('Content-Type', 'application/json')

  const response = await fetch(url, {
    ...requestOptions,
    method,
    headers: requestHeaders,
    body: multipart || body === undefined ? body : JSON.stringify(body),
    credentials: 'same-origin',
    mode: 'same-origin',
    cache: 'no-store',
  })

  if (!response.ok) {
    const details = await response.json().catch(() => null)
    const fallback = response.status === 403 ? 'Access denied.' : `Request failed (${response.status}).`
    const error = new Error(details?.detail || fallback)
    error.status = response.status
    error.details = details
    if (notifySession && response.status === 401) window.dispatchEvent(new Event(SESSION_INVALID))
    if (notifySession && details?.code === 'password_change_required') {
      window.dispatchEvent(new Event(PASSWORD_REQUIRED))
    }
    throw error
  }

  return response.status === 204 || method.toUpperCase() === 'HEAD' ? null : response.json()
}

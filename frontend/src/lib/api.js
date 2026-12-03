export const SESSION_INVALID = 'portal:session-invalid'
export const PASSWORD_REQUIRED = 'portal:password-required'

function getCsrfToken() {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('csrftoken='))
  return cookie ? decodeURIComponent(cookie.slice('csrftoken='.length)) : null
}

function apiUrl(path) {
  const url = new URL('/api/' + path.replace(/^\/+/, ''), window.location.origin)
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) {
    throw new TypeError('Expected an API path under /api/.')
  }
  return url
}

function responseError(status, details, notifySession = true) {
  const fallback = status === 403 ? 'Access denied.' : `Request failed (${status}).`
  const error = new Error(details?.detail || fallback)
  error.status = status
  error.details = details
  if (notifySession && status === 401) window.dispatchEvent(new Event(SESSION_INVALID))
  if (notifySession && details?.code === 'password_change_required') window.dispatchEvent(new Event(PASSWORD_REQUIRED))
  return error
}

export async function apiRequest(path, options = {}) {
  const url = apiUrl(path)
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
    throw responseError(response.status, details, notifySession)
  }

  return response.status === 204 || method.toUpperCase() === 'HEAD' ? null : response.json()
}

export async function apiUpload(path, body, { method = 'POST', onProgress } = {}) {
  const url = apiUrl(path)
  if (!getCsrfToken()) await apiRequest('auth/csrf/', { notifySession: false })
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open(method, url.href)
    request.setRequestHeader('Accept', 'application/json')
    const token = getCsrfToken()
    if (token) request.setRequestHeader('X-CSRFToken', token)
    request.responseType = 'json'
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round(event.loaded / event.total * 100))
    }
    request.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'))
    request.onabort = () => reject(new Error('The upload was interrupted.'))
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve(request.response)
      else reject(responseError(request.status, request.response))
    }
    request.send(body)
  })
}

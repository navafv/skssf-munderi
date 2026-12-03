export const SESSION_INVALID = 'portal:session-invalid'
export const PASSWORD_REQUIRED = 'portal:password-required'

let sessionEpoch = 0
let csrfPending
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE'])

export function retireRequests() {
  sessionEpoch += 1
  csrfPending = null
  for (const read of reads.values()) read.controller.abort()
  reads.clear()
}

function checkEpoch(epoch) {
  if (epoch !== sessionEpoch) throw new DOMException('The account changed.', 'AbortError')
}

function getCsrfToken() {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('csrftoken='))
  if (!cookie) return null
  try { return decodeURIComponent(cookie.slice('csrftoken='.length)) } catch { return null }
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
  const error = new Error(typeof details?.detail === 'string' ? details.detail : fallback)
  error.status = status
  error.details = details
  if (notifySession && status === 401) window.dispatchEvent(new Event(SESSION_INVALID))
  if (notifySession && details?.code === 'password_change_required') window.dispatchEvent(new Event(PASSWORD_REQUIRED))
  return error
}

function networkError() {
  return new Error(navigator.onLine ? 'Unable to reach the portal. Try again.' : 'You’re offline. Reconnect to continue.')
}

function csrfToken() {
  const token = getCsrfToken()
  if (token) return Promise.resolve(token)
  if (csrfPending) return csrfPending
  const request = apiRequest('auth/csrf/', { notifySession: false }).then(() => {
    const loaded = getCsrfToken()
    if (!loaded) throw new Error('A secure session could not be started. Allow cookies and try again.')
    return loaded
  }).finally(() => { if (csrfPending === request) csrfPending = null })
  csrfPending = request
  return request
}

export async function apiRequest(path, options = {}) {
  const epoch = sessionEpoch
  const url = apiUrl(path)
  const { method = 'GET', body, headers, responseType = 'json', notifySession = true, ...requestOptions } = options
  const requestHeaders = new Headers(headers)
  if (responseType === 'json') requestHeaders.set('Accept', 'application/json')

  if (!safeMethods.has(method.toUpperCase())) {
    if (!navigator.onLine) throw networkError()
    requestHeaders.set('X-CSRFToken', await csrfToken())
    checkEpoch(epoch)
  }
  const multipart = body instanceof FormData
  if (body !== undefined && !multipart) requestHeaders.set('Content-Type', 'application/json')

  let response
  try {
    response = await fetch(url, {
      ...requestOptions, method, headers: requestHeaders,
      body: multipart || body === undefined ? body : JSON.stringify(body),
      credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw networkError()
  }
  if (!response.ok) {
    const details = await response.json().catch(() => null)
    checkEpoch(epoch)
    throw responseError(response.status, details, notifySession)
  }
  if (response.status === 204 || method.toUpperCase() === 'HEAD') {
    checkEpoch(epoch)
    return null
  }
  const result = responseType === 'blob' ? await response.blob() : await response.json()
  checkEpoch(epoch)
  return result
}

export async function apiUpload(path, body, { method = 'POST', onProgress, signal } = {}) {
  const epoch = sessionEpoch
  const url = apiUrl(path)
  if (!navigator.onLine) throw networkError()
  const token = await csrfToken()
  checkEpoch(epoch)
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    const abort = () => request.abort()
    request.open(method, url.href)
    request.setRequestHeader('Accept', 'application/json')
    request.setRequestHeader('X-CSRFToken', token)
    request.responseType = 'json'
    request.upload.onprogress = (event) => {
      if (epoch === sessionEpoch && event.lengthComputable) onProgress?.(Math.round(event.loaded * 100 / event.total))
    }
    request.onerror = () => reject(networkError())
    request.onabort = () => reject(new DOMException('The upload was interrupted.', 'AbortError'))
    request.onload = () => {
      try {
        checkEpoch(epoch)
        if (request.status >= 200 && request.status < 300) resolve(request.response)
        else reject(responseError(request.status, request.response))
      } catch (error) { reject(error) }
    }
    request.onloadend = () => signal?.removeEventListener('abort', abort)
    signal?.addEventListener('abort', abort, { once: true })
    request.send(body)
  })
}

const reads = new Map()

export function subscribeRead(path) {
  const key = sessionEpoch + ':' + path
  let read = reads.get(key)
  if (!read) {
    const controller = new AbortController()
    read = { count: 0, controller, promise: apiRequest(path, { signal: controller.signal }) }
    reads.set(key, read)
    const finish = () => { if (reads.get(key) === read) reads.delete(key) }
    read.promise.then(finish, finish)
  }
  read.count += 1
  return {
    promise: read.promise,
    release() {
      read.count -= 1
      if (read.count === 0 && reads.get(key) === read) {
        reads.delete(key)
        read.controller.abort()
      }
    },
  }
}

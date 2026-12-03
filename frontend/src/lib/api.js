export const SESSION_INVALID = 'portal:session-invalid'
export const PASSWORD_REQUIRED = 'portal:password-required'

let sessionEpoch = 0
let csrfPending
let sessionRequests = new AbortController()
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE'])

export function retireRequests() {
  sessionEpoch += 1
  sessionRequests.abort()
  sessionRequests = new AbortController()
  csrfPending = null
  for (const [key, read] of reads) {
    if (read.publicRead) continue
    read.controller.abort()
    reads.delete(key)
  }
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
  const fallback = {
    400: 'Review the form or applied filters.',
    401: 'Sign in to continue.',
    403: 'Access denied.',
    404: 'The requested record was not found.',
    409: 'The record changed. Refresh it before trying again.',
    429: 'Too many requests. Wait before trying again.',
  }[status] || (status >= 500 ? 'The portal could not complete this request.' : `Request failed (${status}).`)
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

function csrfToken(refresh = false) {
  const token = refresh ? null : getCsrfToken()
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

function requestSignal(signal) {
  return signal ? AbortSignal.any([signal, sessionRequests.signal]) : sessionRequests.signal
}

export function apiRequest(path, options = {}) {
  return sendRequest(path, options, false)
}

async function sendRequest(path, options, refreshCsrf) {
  const epoch = sessionEpoch
  const url = apiUrl(path)
  const { method = 'GET', body, headers, responseType = 'json', notifySession = true, publicRead = false,
    signal: requestedSignal, ...requestOptions } = options
  if (publicRead && (method.toUpperCase() !== 'GET' || url.pathname !== '/api/branding/')) {
    throw new TypeError('Expected the public branding endpoint.')
  }
  const signal = publicRead ? requestedSignal : requestSignal(requestedSignal)
  const write = !safeMethods.has(method.toUpperCase())
  signal?.throwIfAborted()
  const requestHeaders = new Headers(headers)
  if (responseType === 'json') requestHeaders.set('Accept', 'application/json')

  if (write) {
    if (!navigator.onLine) throw networkError()
    requestHeaders.set('X-CSRFToken', await csrfToken(refreshCsrf))
    signal.throwIfAborted()
    checkEpoch(epoch)
  }
  const multipart = body instanceof FormData
  if (body !== undefined && !multipart) requestHeaders.set('Content-Type', 'application/json')

  let response
  try {
    response = await fetch(url, {
      ...requestOptions, method, headers: requestHeaders, signal,
      body: multipart || body === undefined ? body : JSON.stringify(body),
      credentials: publicRead ? 'omit' : 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw networkError()
  }
  if (!response.ok) {
    const details = await response.json().catch(() => null)
    if (!publicRead) checkEpoch(epoch)
    signal?.throwIfAborted()
    // The server rejects failed CSRF checks before the mutation runs.
    if (write && !refreshCsrf && response.status === 403 && details?.code === 'csrf_failed') {
      return sendRequest(path, options, true)
    }
    throw responseError(response.status, details, notifySession && !publicRead)
  }
  if (response.status === 204 || method.toUpperCase() === 'HEAD') {
    if (!publicRead) checkEpoch(epoch)
    return null
  }
  if (responseType === 'json' && !response.headers.get('Content-Type')?.includes('json')) {
    throw new Error('The portal returned an unexpected response.')
  }
  const result = responseType === 'blob' ? await response.blob() : await response.json()
  signal?.throwIfAborted()
  if (!publicRead) checkEpoch(epoch)
  return result
}

export function apiUpload(path, body, options = {}) {
  return uploadRequest(path, body, options, false)
}

async function uploadRequest(path, body, options, refreshCsrf) {
  const { method = 'POST', onProgress, signal: requestedSignal } = options
  const signal = requestSignal(requestedSignal)
  signal.throwIfAborted()
  const epoch = sessionEpoch
  const url = apiUrl(path)
  if (!navigator.onLine) throw networkError()
  const token = await csrfToken(refreshCsrf)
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
      if (!signal.aborted && epoch === sessionEpoch && event.lengthComputable) onProgress?.(Math.round(event.loaded * 100 / event.total))
    }
    request.onerror = () => reject(networkError())
    request.onabort = () => reject(new DOMException('The upload was interrupted.', 'AbortError'))
    request.onload = () => {
      try {
        checkEpoch(epoch)
        signal.throwIfAborted()
        if (request.status === 403 && request.response?.code === 'csrf_failed' && !refreshCsrf) {
          resolve(uploadRequest(path, body, options, true))
        } else if (request.status >= 200 && request.status < 300) {
          if (request.status !== 204 && !request.response) throw new Error('The upload returned an unexpected response.')
          resolve(request.response)
        } else reject(responseError(request.status, request.response))
      } catch (error) { reject(error) }
    }
    request.onloadend = () => signal?.removeEventListener('abort', abort)
    signal.addEventListener('abort', abort, { once: true })
    try { request.send(body) }
    catch (error) {
      signal.removeEventListener('abort', abort)
      reject(error)
    }
  })
}

const reads = new Map()

export function subscribeRead(path, { publicRead = false } = {}) {
  const key = (publicRead ? 'public' : sessionEpoch) + ':' + path
  let read = reads.get(key)
  if (!read) {
    const controller = new AbortController()
    const promise = Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new DOMException('The request was cancelled.', 'AbortError')
      return apiRequest(path, { signal: controller.signal, publicRead })
    })
    read = { count: 0, controller, promise, publicRead }
    reads.set(key, read)
    const finish = () => { if (reads.get(key) === read) reads.delete(key) }
    read.promise.then(finish, finish)
  }
  read.count += 1
  return {
    promise: read.promise,
    release() {
      read.count -= 1
      // Keep the pending read through a same-tick subscriber replacement.
      queueMicrotask(() => {
        if (read.count !== 0 || reads.get(key) !== read) return
        reads.delete(key)
        read.controller.abort()
      })
    },
  }
}

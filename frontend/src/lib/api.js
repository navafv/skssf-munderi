// Keep requests and session cookies on the portal origin.
export async function apiRequest(path, options = {}) {
  const url = new URL('/api/' + path.replace(/^\/+/, ''), window.location.origin)
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) {
    throw new TypeError('Expected an API path under /api/.')
  }

  const { method = 'GET', body, headers, ...requestOptions } = options
  const requestHeaders = new Headers(headers)
  requestHeaders.set('Accept', 'application/json')

  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method.toUpperCase())) {
    const token = document.cookie.split('; ').find((cookie) => cookie.startsWith('csrftoken='))
    if (token) {
      requestHeaders.set('X-CSRFToken', decodeURIComponent(token.slice('csrftoken='.length)))
    }
  }

  if (body !== undefined) {
    requestHeaders.set('Content-Type', 'application/json')
  }

  const response = await fetch(url, {
    ...requestOptions,
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
    mode: 'same-origin',
  })

  if (!response.ok) {
    const error = new Error(`API request failed (${response.status}).`)
    error.status = response.status
    throw error
  }

  return response.status === 204 || method.toUpperCase() === 'HEAD' ? null : response.json()
}

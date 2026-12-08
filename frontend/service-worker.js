const BUILD = /* __PORTAL_BUILD__ */ null
const PREFIX = 'skssf-munderi-shell-'
const CACHE = PREFIX + BUILD.version
const permitted = new Map(Object.entries(BUILD.assets))

async function populate() {
  const cache = await caches.open(CACHE)
  try {
    await Promise.all([...permitted].map(async ([path, mime]) => {
      const request = new Request(new URL(path, self.location.origin), {
        credentials: 'omit', cache: 'reload', mode: 'same-origin', redirect: 'error',
      })
      const response = await fetch(request)
      const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() || ''
      const directive = response.headers.get('Cache-Control') || ''
      if (!response.ok || response.redirected || response.url !== request.url ||
          !mime.includes(type) || /(?:^|,)\s*(?:private|no-store)\b/i.test(directive)) {
        throw new Error('Public shell asset was not available.')
      }
      await cache.put(path, response)
    }))
  } catch (error) {
    await caches.delete(CACHE)
    throw error
  }
}

self.addEventListener('install', (event) => event.waitUntil(populate()))
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)))
  await self.clients.claim()
})()))

self.addEventListener('message', (event) => {
  if (event.data?.type === 'ACTIVATE_PORTAL_UPDATE' && event.source?.url &&
      new URL(event.source.url).origin === self.location.origin) event.waitUntil(self.skipWaiting())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('Authorization') || request.headers.has('Range')) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = url.pathname
  // Leave Django and raw storage requests entirely outside the service worker.
  if (/^\/(?:api|admin|media|private-media|static)(?:\/|$)/.test(path)) return
  if (request.mode === 'navigate') {
    if (!/^\/(?:$|(?:login|dashboard|account|organizations|organization|activity|events|assigned-events|points|my-points|my-activities|activities|activity-configuration|performance|analytics|rankings|clusters|units|settings|accounts|reports|announcements|notifications)(?:\/|$))/.test(path)) return
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE)
      return (await cache.match('/offline.html')) || Response.error()
    }))
    return
  }
  if (url.search || !permitted.has(path) || path === '/offline.html') return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    return (await cache.match(path)) || fetch(request)
  })())
})

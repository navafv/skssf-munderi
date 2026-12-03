import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const publicAssets = {
  '/offline.html': ['text/html'],
  '/offline.css': ['text/css'],
  '/theme.js': ['text/javascript', 'application/javascript'],
  '/manifest.webmanifest': ['application/manifest+json', 'application/json'],
  '/icons/portal.svg': ['image/svg+xml'],
  '/icons/portal-192.png': ['image/png'],
  '/icons/portal-512.png': ['image/png'],
  '/icons/portal-maskable.png': ['image/png'],
  '/icons/portal-apple.png': ['image/png'],
}

export function portalPwa() {
  return {
    name: 'portal-pwa',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml() {
      return [{
        tag: 'meta', injectTo: 'head-prepend',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; frame-src 'none'; worker-src 'self'; base-uri 'none'; form-action 'self'",
        },
      }]
    },
    generateBundle(_options, bundle) {
      const assets = { ...publicAssets }
      function addChunk(chunk) {
        if (!chunk || chunk.type !== 'chunk' || assets['/' + chunk.fileName]) return
        assets['/' + chunk.fileName] = ['text/javascript', 'application/javascript']
        for (const name of chunk.viteMetadata?.importedCss ?? []) assets['/' + name] = ['text/css']
        for (const name of chunk.imports) addChunk(bundle[name])
      }
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.isEntry) addChunk(chunk)
      }
      // Vite may emit the entry stylesheet as a standalone asset.
      for (const name of Object.keys(bundle)) {
        if (name.endsWith('.css') && !Object.values(bundle).some((chunk) =>
          chunk.type === 'chunk' && !chunk.isEntry && chunk.viteMetadata?.importedCss?.has(name))) {
          assets['/' + name] = ['text/css']
        }
      }
      const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
      const hash = createHash('sha256').update(worker).update(JSON.stringify(assets))
      for (const path of Object.keys(publicAssets)) hash.update(readFileSync(new URL('./public' + path, import.meta.url)))
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: worker.replace('/* __PORTAL_BUILD__ */ null', JSON.stringify({ version: hash.digest('hex').slice(0, 16), assets })),
      })
    },
  }
}

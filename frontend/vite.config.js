import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { portalPwa } from './pwa.build.js'

export default defineConfig({
  plugins: [react(), tailwindcss(), portalPwa()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api/': { target: 'http://127.0.0.1:8000' },
      "/admin/": { target: "http://127.0.0.1:8000" },
      "/static/": { target: "http://127.0.0.1:8000" },
    },
  },
})

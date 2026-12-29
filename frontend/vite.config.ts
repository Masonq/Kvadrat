import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { i18n } from './i18n.plugin.mjs'

export default defineConfig({
  plugins: [i18n(), react()],
  worker: { format: 'es' },
  server: {
    host: true,
    proxy: {
      '/api': 'http://127.0.0.1:8114',
      '/media': 'http://127.0.0.1:8114',
      '/embed': 'http://127.0.0.1:8114',
    },
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'      // otherwise it lands in the map file and drags it to every page
          if (id.includes('maplibre-gl') && !id.includes('.css')) return 'map'
          if (/node_modules\/(motion|framer-motion)/.test(id)) return 'anim'
          if (/node_modules\/gsap/.test(id)) return 'gsap'
        },
      },
    },
  },
})

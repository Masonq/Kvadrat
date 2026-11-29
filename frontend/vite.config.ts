import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  server: {
    host: true,
    proxy: {
      '/api': 'http://127.0.0.1:8113',
      '/media': 'http://127.0.0.1:8113',
      '/embed': 'http://127.0.0.1:8113',
    },
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('maplibre-gl')) return 'map'
          if (/node_modules\/(gsap|lenis|motion|framer-motion)/.test(id)) return 'anim'
        },
      },
    },
  },
})

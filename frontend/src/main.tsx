import '@fontsource-variable/golos-text'
import 'maplibre-gl/dist/maplibre-gl.css'
import './styles.css'
import './admin.css'
import { keepFresh } from './fresh'
import { start } from './i18n'

// the language first: texts outside components are read while the app loads
start().then(() => import('./Root'))
// Safari ignores user-scalable: stop its page pinch, photos and maps handle their own gestures
addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false })
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
// an open tab from before a deploy asks for files that are gone: reload, but not in circles
addEventListener('vite:preloadError', () => { if (Date.now() - Number(sessionStorage.kvart_reload || 0) > 60_000) { sessionStorage.kvart_reload = String(Date.now()); location.reload() } })
if (import.meta.env.PROD) keepFresh()

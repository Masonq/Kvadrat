import '@fontsource-variable/nunito'
import '@fontsource/caveat/500.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import './styles.css'
import { start } from './i18n'

// the language first: texts outside components are read while the app loads
start().then(() => import('./Root'))
// Safari ignores user-scalable: stop its page pinch, photos and maps handle their own gestures
addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false })
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
// an open tab from before a deploy asks for files that are gone: reload once
addEventListener('vite:preloadError', () => { if (!sessionStorage.kvart_reload) { sessionStorage.kvart_reload = '1'; location.reload() } })

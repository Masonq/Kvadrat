import { api } from './api'

/** Where a visit came from — for the owner's stats. Links we hand out carry ?src=… (tg, share, widget, bot). */
let landing: string | null = null
try {
  const s = new URLSearchParams(location.search).get('src')
  if (s) { landing = s; sessionStorage.setItem('kv_src', s) } else landing = sessionStorage.getItem('kv_src')
} catch { /* */ }
let next: string | null = null
export const setNextSrc = (s: string) => { next = s }

function srcFor(): string {
  if (next) { const n = next; next = null; return n }
  const p = location.pathname
  if (p === '/') return 'feed'
  if (p.startsWith('/map')) return 'map'
  if (p.startsWith('/search')) return 'search'
  if (p.startsWith('/a/')) return 'agent'
  if (landing) { const l = landing; landing = null; try { sessionStorage.removeItem('kv_src') } catch { /* */ } return l }
  return 'direct'
}

const sent = new Set<string>()
export function trackView(id: number) {
  const k = `v${id}`
  if (sent.has(k)) return
  sent.add(k)
  api(`/api/listings/${id}/track`, { body: { kind: 'view', src: srcFor() } }).catch(() => {})
}
export function trackImpression(id: number) {
  const k = `i${id}`
  if (sent.has(k)) return
  sent.add(k)
  api(`/api/listings/${id}/track`, { body: { kind: 'impression' } }).catch(() => {})
}

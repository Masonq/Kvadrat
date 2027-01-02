export type Deal = 'rent' | 'daily' | 'sale'
export type City = 'beograd' | 'novi-sad'

export interface Filters {
  deal: Deal; city: City; districts: string[]; rooms: number[]; amenities: string[]
  price_min?: number | null; price_max?: number | null; m2_min?: number | null; m2_max?: number | null
  direct?: boolean; with_photo?: boolean; polygon: [number, number][]; zones?: [number, number][][]; q?: string
}
export interface Owner { id: number; name: string | null; agency: string | null; avatar: string | null }
export interface Card {
  id: number; deal: Deal; city: City; district: string | null; area: string | null; address: string | null
  price: number | null; price_m2: number | null; m2: number | null; rooms: number | null; floor: number | null; total_floors: number | null
  furnished: string | null; pets: boolean | null; photos: string[]; photo_count: number; posted_at: string | null; title: string | null
  source: string; source_name: string | null; lat: number | null; lng: number | null; geo_exact: boolean
  edges?: Record<string, string>; placed?: boolean; deposit?: number | null
  direct?: boolean; owner?: Owner | null; active?: boolean; price_drop: number | null; top?: boolean; color?: boolean
}
export interface Bench { low: number; mid: number; high: number; n: number; delta: number; verdict: 'ok' | 'low' | 'high' | 'odd' }
export interface Detail extends Card {
  contacts?: { phone?: string; telegram?: string; whatsapp?: string; viber?: string }
  status?: string; mine?: boolean; description: string | null; lang: string | null; url: string
  elevator: boolean | null; parking: boolean | null; terrace: boolean | null; ac: boolean | null; heating: string | null
  translation?: { title: string; description: string }; can_translate: boolean; similar: Card[]; bench: Bench | null; half?: boolean
}
export interface User {
  id: number; name: string | null; email: string | null; username: string | null; tg: boolean; admin: boolean; mod: boolean; lang: string; avatar: string | null; phone: string | null
  prefs: Record<string, boolean>
}

/** The outlined places of the map: a flat in any of them fits. */
export const zonesOf = (f: Filters) => [f.polygon, ...(f.zones || [])].filter((z) => z.length > 2)
export const emptyFilters = (deal: Deal = 'rent'): Filters => ({ deal, city: 'beograd', districts: [], rooms: [], amenities: [], polygon: [] })

let token: string | null = null
try { token = localStorage.getItem('kvart_token') } catch { /* private mode */ }
export function setToken(t: string | null) {
  token = t
  try { if (t) localStorage.setItem('kvart_token', t); else localStorage.removeItem('kvart_token') } catch { /* */ }
}
export const hasToken = () => !!token

export class ApiError extends Error {
  status: number
  constructor(s: number, m: string) { super(m); this.status = s }
}
let onExpired = () => {}
export const whenExpired = (f: () => void) => { onExpired = f }

function fail(status: number, raw: string) {
  let m = raw
  try { m = JSON.parse(raw).detail || raw } catch { /* not json */ }
  if (status === 401 && token && m === 'auth') { setToken(null); onExpired() }
  return new ApiError(status, typeof m === 'string' ? m : 'bad')
}

export async function api<T = any>(path: string, o: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, {
      method: o.method || (o.body ? 'POST' : 'GET'), signal: o.signal,
      headers: { ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: o.body ? JSON.stringify(o.body) : undefined,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError(0, 'network')
  }
  if (!r.ok) throw fail(r.status, await r.text())
  return r.json()
}

/** Photo upload with progress (fetch can't report it). */
export function upload(file: File, onProgress: (p: number) => void): Promise<{ url: string }> {
  return new Promise((ok, bad) => {
    const x = new XMLHttpRequest()
    const d = new FormData()
    d.append('file', file)
    x.open('POST', '/api/upload')
    if (token) x.setRequestHeader('Authorization', `Bearer ${token}`)
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    x.onload = () => (x.status < 300 ? ok(JSON.parse(x.responseText)) : bad(fail(x.status, x.responseText)))
    x.onerror = () => bad(new ApiError(0, 'network'))
    x.send(d)
  })
}

const FLAGS = ['direct', 'with_photo'] as const
export function toQuery(f: Filters, sort = 'best') {
  const p = new URLSearchParams({ deal: f.deal })
  if (f.city !== 'beograd') p.set('city', f.city)
  if (f.districts.length) p.set('d', f.districts.join('|'))
  if (f.rooms.length) p.set('r', f.rooms.join(','))
  if (f.amenities.length) p.set('a', f.amenities.join(','))
  for (const [k, v] of [['pmin', f.price_min], ['pmax', f.price_max], ['mmin', f.m2_min], ['mmax', f.m2_max]] as const) if (v) p.set(k, String(+v.toFixed(2)))
  for (const k of FLAGS) if (f[k]) p.set(k, '1')
  if (f.polygon.length) p.set('poly', zonesOf(f).map((z) => z.map((x) => x.map((n) => n.toFixed(5)).join(',')).join(';')).join('|'))
  if (f.q) p.set('q', f.q)
  if (sort !== 'best') p.set('sort', sort)
  return p.toString()
}
export function fromQuery(p: URLSearchParams): { f: Filters; sort: string } {
  const n = (k: string) => Number(p.get(k)) || null
  const list = (k: string, s: string) => (p.get(k) || '').split(s).filter(Boolean)
  const zones = list('poly', '|').slice(0, 10).map((z) => z.split(';').map((s) => s.split(',').map(Number) as [number, number])).filter((z) => z.length > 2 && z.flat().every(Number.isFinite))
  const f: Filters = {
    ...emptyFilters(p.get('deal') === 'sale' ? 'sale' : p.get('deal') === 'daily' ? 'daily' : 'rent'),
    city: p.get('city') === 'novi-sad' ? 'novi-sad' : 'beograd', districts: list('d', '|'), rooms: list('r', ',').map(Number), amenities: list('a', ','),
    price_min: n('pmin'), price_max: n('pmax'), m2_min: n('mmin'), m2_max: n('mmax'), q: p.get('q') || '',
    polygon: zones[0] || [], zones: zones.slice(1),
  }
  for (const k of FLAGS) if (p.get(k)) f[k] = true
  return { f, sort: p.get('sort') || 'best' }
}
export const filterCount = (f: Filters) =>
  [f.districts.length, f.rooms.length, f.amenities.length, f.price_min || f.price_max, f.m2_min || f.m2_max, f.direct, f.with_photo, f.polygon.length].filter(Boolean).length

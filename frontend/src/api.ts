export type Deal = 'rent' | 'daily' | 'sale'
export type City = 'beograd' | 'novi-sad'

export interface Filters {
  deal: Deal
  city: City
  districts: string[]
  price_min?: number | null
  price_max?: number | null
  rooms: number[]
  m2_min?: number | null
  m2_max?: number | null
  not_first?: boolean
  not_last?: boolean
  furnished: string[]
  pets?: boolean
  owner?: boolean
  direct?: boolean
  below_market?: boolean
  exact_geo?: boolean
  polygon: [number, number][]
  q?: string
}

export interface Card {
  id: number
  deal: Deal
  city: City
  district: string | null
  area: string | null
  address: string | null
  price: number | null
  price_m2: number | null
  m2: number | null
  rooms: number | null
  floor: number | null
  total_floors: number | null
  furnished: string | null
  pets: boolean | null
  advertiser: 'owner' | 'agency' | null
  photos: string[]
  photo_count: number
  title: string | null
  posted_at: string | null
  source: string
  source_name: string | null
  market_delta: number | null
  dup_count: number
  lat: number | null
  lng: number | null
  geo_exact: boolean
  price_drop: number | null
  direct?: boolean
  owner?: Owner | null
  active?: boolean
}

export interface Detail extends Card {
  contacts?: Contacts
  status?: string
  description: string | null
  lang: string | null
  url: string
  elevator: boolean | null
  parking: boolean | null
  terrace: boolean | null
  ac: boolean | null
  heating: string | null
  deposit: number | null
  price_history: { t: string; p: number }[]
  active: boolean
  first_seen: string
  translation?: { title: string; description: string }
  can_translate: boolean
  also_on: { source: string; source_name: string; url: string; price: number; active: boolean }[]
  district_median_m2?: number
  district_count?: number
  similar: Card[]
}

export interface User { id: number; name: string | null; username: string | null; lang: string; admin: boolean; bot: string; role: 'seeker' | 'owner' | 'agent' | null; onboarded: boolean; partner: boolean; slug: string | null; avatar: string | null }
export interface Owner { id: number; name: string | null; agency: string | null; slug: string | null; partner: boolean; avatar: string | null; role: string | null; username: string | null }
export type Contacts = { telegram?: string; whatsapp?: string; viber?: string; phone?: string }

export const emptyFilters = (deal: Deal = 'rent', city: City = 'beograd'): Filters => ({
  deal, city, districts: [], rooms: [], furnished: [], polygon: [],
})

let token: string | null = null
try { token = localStorage.getItem('kv_token') } catch { /* */ }

export function setToken(t: string | null) {
  token = t
  try { t ? localStorage.setItem('kv_token', t) : localStorage.removeItem('kv_token') } catch { /* */ }
}
export const hasToken = () => !!token

export class ApiError extends Error { status: number; constructor(s: number, m: string) { super(m); this.status = s } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const r = await fetch(path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  })
  if (r.status === 401 && token) setToken(null)
  if (!r.ok) throw new ApiError(r.status, await r.text())
  return r.json()
}

export function img(u?: string | null) {
  return u || ''
}

/** Filters <-> URL query string so searches are shareable and survive reloads. */
export function filtersToQuery(f: Filters, sort?: string): string {
  const p = new URLSearchParams()
  p.set('deal', f.deal)
  p.set('city', f.city)
  if (f.districts.length) p.set('d', f.districts.join('|'))
  if (f.rooms.length) p.set('r', f.rooms.join(','))
  if (f.price_min) p.set('pmin', String(f.price_min))
  if (f.price_max) p.set('pmax', String(f.price_max))
  if (f.m2_min) p.set('mmin', String(f.m2_min))
  if (f.m2_max) p.set('mmax', String(f.m2_max))
  if (f.furnished.length) p.set('furn', f.furnished.join(','))
  for (const k of ['not_first', 'not_last', 'pets', 'owner', 'direct', 'below_market', 'exact_geo'] as const) if (f[k]) p.set(k, '1')
  if (f.polygon.length) p.set('poly', f.polygon.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(';'))
  if (f.q) p.set('q', f.q)
  if (sort && sort !== 'best') p.set('sort', sort)
  return p.toString()
}

export function queryToFilters(qs: string): { f: Filters; sort: string } {
  const p = new URLSearchParams(qs)
  const num = (k: string) => (p.get(k) ? Number(p.get(k)) : null)
  const deal = (['rent', 'daily', 'sale'].includes(p.get('deal') || '') ? p.get('deal') : 'rent') as Deal
  const city = (p.get('city') === 'novi-sad' ? 'novi-sad' : 'beograd') as City
  const f: Filters = {
    deal, city,
    districts: p.get('d') ? p.get('d')!.split('|') : [],
    rooms: p.get('r') ? p.get('r')!.split(',').map(Number).filter((x) => !isNaN(x)) : [],
    price_min: num('pmin'), price_max: num('pmax'), m2_min: num('mmin'), m2_max: num('mmax'),
    furnished: p.get('furn') ? p.get('furn')!.split(',') : [],
    polygon: p.get('poly') ? p.get('poly')!.split(';').map((s) => s.split(',').map(Number) as [number, number]) : [],
    q: p.get('q') || '',
  }
  for (const k of ['not_first', 'not_last', 'pets', 'owner', 'direct', 'below_market', 'exact_geo'] as const) if (p.get(k)) f[k] = true
  return { f, sort: p.get('sort') || 'best' }
}

export function activeFilterCount(f: Filters) {
  let n = 0
  if (f.districts.length) n++
  if (f.rooms.length) n++
  if (f.price_min || f.price_max) n++
  if (f.m2_min || f.m2_max) n++
  if (f.furnished.length) n++
  for (const k of ['not_first', 'not_last', 'pets', 'owner', 'direct', 'below_market', 'exact_geo'] as const) if (f[k]) n++
  if (f.polygon.length) n++
  return n
}

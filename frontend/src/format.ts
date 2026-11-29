import type { Card, Deal } from './api'
import { fmt, type Dict } from './i18n'

export const num = (n: number) => Math.round(n).toLocaleString('de-DE')

export function priceParts(price: number | null, deal: Deal, t: Dict) {
  if (price == null) return { main: '—', per: '' }
  const per = deal === 'rent' ? t.per_rent : deal === 'daily' ? t.per_daily : ''
  return { main: `€ ${num(price)}`, per }
}

export function roomsLabel(r: number | null, t: Dict) {
  if (r == null) return null
  const k = r >= 4 ? 'rooms_4' : r === 0.5 ? 'rooms_05' : `rooms_${String(r).replace('.', '')}`
  return (t as any)[k] || `${r}`
}

export function roomsShort(r: number, t: Dict) {
  return t.rooms_short[String(r >= 4 ? 4 : r)] ?? String(r)
}

export function floorLabel(c: Pick<Card, 'floor' | 'total_floors'>, t: Dict) {
  if (c.floor == null) return null
  if (c.floor <= 0) return t.ground
  return c.total_floors ? `${c.floor}/${c.total_floors} ${t.floor}` : `${c.floor} ${t.floor}`
}

export function ago(iso: string | null, t: Dict) {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 90) return t.ago_now
  if (s < 3600) return fmt(t.ago_m, Math.round(s / 60))
  if (s < 86400) return fmt(t.ago_h, Math.round(s / 3600))
  return fmt(t.ago_d, Math.round(s / 86400))
}

export function placeLine(c: Pick<Card, 'district' | 'area'>) {
  // sites often repeat the district inside the area name ("Crveni Krst Zvezdara") — strip it
  let area = c.area || ''
  if (c.district && area) area = area.replace(new RegExp(`\\s*${c.district}\\s*`, 'i'), ' ').replace(/\s{2,}/g, ' ').trim()
  const parts = [c.district, area && area !== c.district ? area : null].filter(Boolean)
  return parts.join(' · ')
}

export const SOURCE_NAMES: Record<string, string> = { '4zida': '4zida.rs', cityexpert: 'CityExpert', tg: 'Telegram', user: 'Kvadrat' }
/** Short source name for buttons ("Telegram", "4zida.rs"). */
export const sourceName = (c: { source: string; source_name?: string | null }) => SOURCE_NAMES[c.source] || c.source
/** Full source name for details (Telegram channel title). */
export const sourceFull = (c: { source: string; source_name: string | null }) =>
  c.source === 'tg' && c.source_name ? `Telegram · ${c.source_name}` : sourceName(c)

/** Clean localized title built from facts (source titles are long and inconsistent). */
export function titleOf(c: Pick<Card, 'rooms' | 'm2' | 'title'>, t: Dict) {
  let base = t.apt_cap
  if (c.rooms != null) {
    const r = roomsLabel(c.rooms, t)
    base = c.rooms === 0.5 || c.rooms >= 4 ? r : `${r} ${t.apt}`
  }
  return c.m2 ? `${base}, ${c.m2}\u00a0${t.m2}` : base
}

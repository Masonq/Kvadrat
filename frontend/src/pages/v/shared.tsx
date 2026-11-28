import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, emptyFilters, type Card, type City, type Deal } from '../../api'

export interface HomeData {
  total: number; today: number; sources: number; fresh: Card[]; deals: Card[]
  districts: { name: string; count: number; median_m2: number | null; median_price: number }[]
}

/** Real data for design previews: home stats + a page of listings. */
export function useVariantData(deal: Deal, city: City = 'beograd', sort = 'new') {
  const [home, setHome] = useState<HomeData | null>(null)
  const [items, setItems] = useState<Card[]>([])
  useEffect(() => {
    const ac = new AbortController()
    setItems([])
    api<HomeData>(`/api/home?city=${city}&deal=${deal}`, { signal: ac.signal }).then(setHome).catch(() => {})
    api<{ items: Card[] }>('/api/search', {
      body: { filters: { ...emptyFilters(deal, city) }, sort, limit: 40 }, signal: ac.signal,
    }).then((r) => setItems(r.items.filter((c) => c.photos.length))).catch(() => {})
    return () => ac.abort()
  }, [deal, city, sort])
  return { home, items }
}

export const VARIANTS = [
  { n: 1, name: 'Светлый премиум', note: 'Airbnb / Apple: белый, крупные фото, коралловый акцент' },
  { n: 2, name: 'Карта — главный экран', note: 'Uber / Apple Maps: карта + шторка со списком' },
  { n: 3, name: 'Лента как Reels', note: 'Квартиры на весь экран, листаешь вверх' },
  { n: 4, name: 'Журнальный', note: 'Kinfolk / Cereal: кремовый фон, засечки, редакционная вёрстка' },
  { n: 5, name: 'Bento / аналитика', note: 'Linear / виджеты Apple: плитки с цифрами и графиками' },
  { n: 6, name: 'Дерзкий Gen-Z', note: 'Чёрный + кислотный лайм, толстые рамки, стикеры' },
]

/** Floating switcher between design variants (only on /v pages). */
export function VariantBar({ n }: { n: number }) {
  return (
    <nav className="vbar" aria-label="variants">
      <Link to="/v" className="vbar-all">Все</Link>
      {VARIANTS.map((v) => (
        <Link key={v.n} to={`/v/${v.n}`} className={v.n === n ? 'on' : ''}>{v.n}</Link>
      ))}
    </nav>
  )
}

export const per = (deal: Deal) => (deal === 'rent' ? '/мес' : deal === 'daily' ? '/ночь' : '')
export const eur = (n: number | null) => (n == null ? '—' : `€${Math.round(n).toLocaleString('de-DE')}`)
export const roomsRu = (r: number | null) =>
  r == null ? 'Квартира' : r === 0.5 ? 'Студия' : r >= 4 ? '4+ комнаты' : `${String(r).replace('.', ',')}-комн.`
export const placeOf = (c: Card) => [c.district, c.area && c.area !== c.district ? c.area.replace(c.district || '', '').trim() : null].filter(Boolean).join(', ')
export const agoRu = (iso: string | null) => {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} мин`
  if (s < 86400) return `${Math.round(s / 3600)} ч`
  return `${Math.round(s / 86400)} д`
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { IconList } from '@tabler/icons-react'
import { api, fromQuery, toQuery, type Card, type Filters } from '../api'
import { useBack } from '../back'
import { useWide } from '../device'
import { FilterSheet } from '../Filters'
import { num } from '../lib'
import { MapView, type Pick } from '../MapView'
import { Picked, Strip } from '../Picked'
import { useStore } from '../store'
import { useTitle } from '../ui'
import { Find } from './Search'

/** The phone's map. On a wide screen the map stands beside the list, so the address leads there. */
export default function MapPage() {
  useTitle('Карта')
  const wide = useWide()
  const { swap } = useBack()
  useStore()      // redraw the prices when the currency changes
  const [sp, setSp] = useSearchParams()
  const { f, sort } = useMemo(() => fromQuery(sp), [sp]), key = toQuery(f, sort)
  const [sheet, setSheet] = useState(false)
  const [n, setN] = useState<{ all: number; vague: number[] } | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const [on, setOn] = useState<number | null>(null)
  const [near, setNear] = useState<Card | null>(null)
  const [items, setItems] = useState<Card[]>([])
  const go = (x: Filters) => { setPick(null); setOn(null); setNear(null); setSp(new URLSearchParams(toQuery(x, sort)), { replace: true }) }
  useEffect(() => {
    const ac = new AbortController()
    api<{ items: Card[] }>('/api/search', { body: { filters: { ...f, exact_geo: true }, sort, limit: 24 }, signal: ac.signal }).then((r) => setItems(r.items)).catch(() => {})
    return () => ac.abort()
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const choose = useCallback((p: Pick | null) => {
    setNear(null)
    // a price from the row at the bottom only turns the row; everything else brings its own cards
    if (p?.ids.length === 1 && items.some((c) => c.id === p.ids[0])) { setPick(null); setOn(p.ids[0]); return }
    setPick(p); setOn(p?.ids.length ? p.ids[0] : null)
  }, [items])
  if (wide) return <Navigate to={`/search?${key}`} replace />
  const show = (c: Card) => { setOn(c.id); setNear(c) }
  return (
    <main className="mapp">
      <MapView f={f} picked={on} zoomTo={near} onPick={choose} onCount={(_, all, vague) => setN({ all, vague })} onZones={([polygon = [], ...zones]) => go({ ...f, polygon, zones })} />
      <div className="map-top"><Find f={f} go={go} onFilters={() => setSheet(true)} /></div>
      <div className="map-b">
        <div className="map-r"><button className="btn drk" onClick={() => swap(`/search?${key}`)}><IconList size={21} />{n ? `Списком, ${num(n.all + n.vague.length)}` : 'Списком'}</button>{!pick && n && n.vague.length > 0 && <button className="map-vague" onClick={() => choose({ ids: n.vague, title: 'Район не указан', note: 'В этих объявлениях нет ни адреса, ни района' })}>{`Ещё ${num(n.vague.length)} без адреса`}</button>}</div>
        {pick ? <Picked p={pick} on={on} onClose={() => choose(null)} onShow={show} /> : items.length > 0 && <Strip items={items} on={on} onShow={show} />}
      </div>
      <FilterSheet open={sheet} onClose={() => setSheet(false)} value={f} apply={go} />
    </main>
  )
}

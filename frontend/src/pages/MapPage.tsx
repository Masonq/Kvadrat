import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { emptyFilters, filtersToQuery, queryToFilters, type Deal, type Filters } from '../api'
import { useStore } from '../store'
import { MapView } from '../components/MapView'
import { Logo } from '../components/ui'
import { DeskNav } from '../components/Chrome'
import { useCount } from '../components/FilterPanel'
import { num } from '../format'

/** Full-screen map with the same filters as the feed. */
export default function MapPage() {
  const { t, city } = useStore()
  const nav = useNavigate()
  const read = (): Filters => {
    try {
      const s = localStorage.getItem('kv_feed')
      if (s) return queryToFilters(s).f
    } catch { /* */ }
    return emptyFilters('rent', city)
  }
  // filters live in state so a new zone/deal applies instantly (no re-entry needed)
  const [f, setF] = useState<Filters>(read)
  useEffect(() => { setF(read()) }, [city]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = useCount(f)
  const apply = (nf: Filters) => {
    try { localStorage.setItem('kv_feed', filtersToQuery(nf)) } catch { /* */ }
    setF(nf)
  }
  return (
    <div className="map-page">
      <aside className="feed-rail"><Logo /><DeskNav /></aside>
      <div className="map-page-map">
        <MapView f={f} onPolygon={(p) => apply({ ...f, polygon: p })} accent="#ff2d55" />
        <div className="map-page-top">
          <div className="feed-tabs">
            {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
              <button key={d} className={f.deal === d ? 'on' : ''} onClick={() => apply({ ...f, deal: d, price_min: null, price_max: null })}>
                {t[`deal_${d}`]}{f.deal === d && <motion.i layoutId="map-tab" className="tabline" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
              </button>
            ))}
          </div>
          {n != null && <button className="map-page-count tnum" onClick={() => nav(`/?${filtersToQuery(f)}`)}>{num(n)} → {t.nav_feed}</button>}
        </div>
      </div>
    </div>
  )
}

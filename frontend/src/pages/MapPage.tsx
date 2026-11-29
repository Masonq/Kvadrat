import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { activeFilterCount, emptyFilters, filtersToQuery, queryToFilters, type Deal, type Filters } from '../api'
import { useStore } from '../store'
import { MapView } from '../components/MapView'
import { Logo, Sheet } from '../components/ui'
import { IconAdjustmentsHorizontal } from '@tabler/icons-react'
import { fmt } from '../i18n'
import { DeskNav } from '../components/Chrome'
import { FilterPanel, useCount } from '../components/FilterPanel'
import { num } from '../format'

/** Full-screen map with the same filters as the feed. */
export default function MapPage() {
  const [uid] = useState(() => Math.random().toString(36).slice(2, 9)) // new per mount: React's useId repeats after a remount, so the pill flew in from the old page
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
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Filters>(f)
  const dn = useCount(open ? draft : f)
  const nF = activeFilterCount(f)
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
                {t[`deal_${d}`]}{f.deal === d && <motion.i layoutId={`map-tab-${uid}`} className="tabline" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
              </button>
            ))}
          </div>
          <button className="feed-filter map-page-filter" onClick={() => { setDraft(f); setOpen(true) }} aria-label={t.filters}>
            <IconAdjustmentsHorizontal size={22} />{nF > 0 && <i>{nF}</i>}
          </button>
          {n != null && <button className="map-page-count tnum" onClick={() => nav(`/?${filtersToQuery(f)}`)}>{num(n)} → {t.nav_feed}</button>}
        </div>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t.filters}
        footer={<>
          <button className="btn btn-ghost" style={{ flex: 'none' }} onClick={() => setDraft(emptyFilters(draft.deal, draft.city))}>{t.clear}</button>
          <button className="btn btn-primary" onClick={() => { apply(draft); setOpen(false) }}>
            {dn == null ? t.apply : fmt(t.show_n, num(dn))}
          </button>
        </>}>
        <FilterPanel f={draft} set={setDraft} />
      </Sheet>
    </div>
  )
}

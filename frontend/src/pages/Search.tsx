import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { IconAdjustmentsHorizontal, IconBell, IconBellCheck, IconBrandTelegram, IconChevronDown, IconLayoutColumns, IconList, IconMap, IconMoodEmpty } from '@tabler/icons-react'
import { activeFilterCount, api, emptyFilters, filtersToQuery, queryToFilters, type Card, type Filters } from '../api'
import { useStore } from '../store'
import { CardSkeleton, ListingCard } from '../components/ListingCard'
import { FilterPanel, useCount } from '../components/FilterPanel'
import { MapView } from '../components/MapView'
import { Seg, Sheet } from '../components/ui'
import { fmt, plural } from '../i18n'
import { num } from '../format'
import { useReveal } from '../motion'
import { LayoutGroup, motion } from 'motion/react'

type DealT = 'rent' | 'daily' | 'sale'

/** Floating bottom dock (phones): filters · deal · map. Compacts while scrolling down, expands on scroll up. */
function SearchDock({ deal, nFilters, map, onDeal, onFilters, onMap, labels }: {
  deal: DealT; nFilters: number; map: boolean
  onDeal: (d: DealT) => void; onFilters: () => void; onMap: () => void
  labels: Record<'rent' | 'daily' | 'sale' | 'filters' | 'map' | 'list', string>
}) {
  const [compact, setCompact] = useState(false)
  const [uid] = useState(() => Math.random().toString(36).slice(2, 9)) // new per mount: React's useId repeats after a remount, so the pill flew in from the old page
  useEffect(() => {
    let last = window.scrollY, acc = 0
    const h = () => {
      const y = window.scrollY, d = y - last
      last = y
      acc = Math.sign(d) === Math.sign(acc) ? acc + d : d
      if (y < 80) setCompact(false)
      else if (acc > 24) setCompact(true)
      else if (acc < -24) setCompact(false)
    }
    window.addEventListener('scroll', h, { passive: true })
    return () => window.removeEventListener('scroll', h)
  }, [])
  const spring = { type: 'spring' as const, stiffness: 520, damping: 40, mass: 0.8 }
  const deals: DealT[] = compact ? [deal] : ['rent', 'daily', 'sale']
  return (
    <LayoutGroup>
      <motion.div className={`sdock ${compact ? 'compact' : ''}`} layout transition={spring}>
        <motion.button layout transition={spring} className="sdock-btn" onClick={onFilters} aria-label={labels.filters}>
          <IconAdjustmentsHorizontal size={21} />{nFilters > 0 && <i>{nFilters}</i>}
        </motion.button>
        <motion.div layout transition={spring} className="sdock-deals" onClick={compact ? () => setCompact(false) : undefined}>
          {deals.map((d) => (
            <motion.button layout="position" transition={spring} key={d} className={d === deal ? 'on' : ''} onClick={(e) => { if (compact) return; e.stopPropagation(); onDeal(d) }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              {d === deal && <motion.span layoutId={`sdock-on-${uid}`} className="sdock-on" transition={spring} />}
              <span className="sdock-l">{labels[d]}</span>
            </motion.button>
          ))}
        </motion.div>
        <motion.button layout transition={spring} className="sdock-btn" onClick={onMap} aria-label={map ? labels.list : labels.map}>
          {map ? <IconList size={21} /> : <IconMap size={21} />}
        </motion.button>
      </motion.div>
    </LayoutGroup>
  )
}

const SORTS = ['new', 'price_asc', 'price_desc', 'price_m2', 'deal', 'm2_desc'] as const
type View = 'list' | 'map' | 'split'

export function pushHistory(qs: string) {
  try {
    const h: string[] = JSON.parse(localStorage.getItem('kv_hist') || '[]')
    const next = [qs, ...h.filter((x) => x !== qs)].slice(0, 12)
    localStorage.setItem('kv_hist', JSON.stringify(next))
  } catch { /* */ }
}

export default function Search() {
  const { t, lang, user, login, loginPending, toast, setCity } = useStore()
  const loc = useLocation()
  const nav = useNavigate()
  const { f, sort } = useMemo(() => queryToFilters(loc.search), [loc.search])
  const params = new URLSearchParams(loc.search)
  const isDesk = () => window.innerWidth > 860
  const [view, setView] = useState<View>(() => (params.get('view') === 'map' ? 'map' : isDesk() ? 'split' : 'list'))
  const [items, setItems] = useState<Card[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [sheet, setSheet] = useState(params.get('view') === 'filters')
  const [draft, setDraft] = useState<Filters>(f)
  const [loginSheet, setLoginSheet] = useState(false)
  const [savedId, setSavedId] = useState<number | null>(null)
  const wantSave = useRef(params.get('view') === 'save')
  const root = useRef<HTMLDivElement>(null)
  const more = useRef<HTMLDivElement>(null)
  const draftCount = useCount(draft)

  const apply = useCallback((nf: Filters, ns = sort) => {
    const qs = filtersToQuery(nf, ns)
    nav(`/search?${qs}`, { replace: true })
  }, [nav, sort])

  const key = loc.search.replace(/&?view=[a-z]+/, '')
  useEffect(() => {
    setCity(f.city)
    setSavedId(null)
    const ac = new AbortController()
    setLoading(true)
    setPage(1)
    api<{ items: Card[]; total: number; pages: number }>('/api/search', { body: { filters: f, sort, page: 1, limit: 24 }, signal: ac.signal })
      .then((r) => { setItems(r.items); setTotal(r.total); setPages(r.pages); setLoading(false) })
      .catch((e) => { if (e.name !== 'AbortError') setLoading(false) })
    const tm = setTimeout(() => pushHistory(filtersToQuery(f, sort)), 1500)
    return () => { ac.abort(); clearTimeout(tm) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const loadMore = useCallback(() => {
    if (loading || page >= pages) return
    setLoading(true)
    api<{ items: Card[] }>('/api/search', { body: { filters: f, sort, page: page + 1, limit: 24 } })
      .then((r) => { setItems((x) => [...x, ...r.items]); setPage((p) => p + 1); setLoading(false) })
      .catch(() => setLoading(false))
  }, [loading, page, pages, f, sort])

  useEffect(() => {
    const el = more.current
    if (!el) return
    const io = new IntersectionObserver((e) => e[0].isIntersecting && loadMore(), { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [loadMore])

  useReveal(root, [items.length])

  const save = useCallback(async () => {
    if (!user) { setLoginSheet(true); return }
    try {
      const r = await api<{ id: number }>('/api/searches', { body: { filters: f } })
      setSavedId(r.id)
      toast(t.saved)
    } catch { toast(t.error) }
  }, [user, f, t, toast])

  // continue a save that was waiting for login
  useEffect(() => {
    if (user && (wantSave.current || loginSheet)) { wantSave.current = false; setLoginSheet(false); save() }
    else if (!user && wantSave.current) { wantSave.current = false; setLoginSheet(true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const nFilters = activeFilterCount(f)
  const sortLabel = (s: string) => (t as any)[`sort_${s}`] as string
  const showList = view !== 'map' || !isDesk()
  const mobileMap = view === 'map' && !isDesk()

  const SaveBtn = (
    <button className={`btn ${savedId ? 'btn-ghost' : 'btn-accent'} btn-sm`} onClick={savedId ? () => nav('/profile') : save}>
      {savedId ? <IconBellCheck size={17} /> : <IconBell size={17} />}{savedId ? t.saved : t.save_search}
    </button>
  )

  return (
    <div className="page search-page" ref={root}>
      <div className={`search-layout ${view === 'split' ? 'with-map' : view === 'map' ? 'map-only' : ''}`}>
        <aside className="sidebar" data-lenis-prevent>
          <h1>{t.filters}</h1>
          <FilterPanel f={f} set={(nf) => apply(nf)} />
          {nFilters > 0 && <button className="btn btn-ghost btn-sm" style={{ width: '100%' }} onClick={() => apply(emptyFilters(f.deal, f.city))}>{t.reset}</button>}
        </aside>

        {showList && !mobileMap && (
          <main className="results">
            <div className="results-head">
              <h2 className="tnum">{total == null ? t.loading : `${num(total)} ${plural(lang, total, t.pl.apts)}`}</h2>
              <div className="toolbar">
                <div className="select">
                  <select value={sort} onChange={(e) => apply(f, e.target.value)} aria-label={t.sort}>
                    {SORTS.map((s) => <option key={s} value={s}>{sortLabel(s)}</option>)}
                  </select>
                  <IconChevronDown size={14} />
                </div>
                <span className="mob-hide">
                  <Seg id="view" value={view} onChange={setView} options={[
                    { v: 'list', label: <IconList size={16} /> }, { v: 'split', label: <IconLayoutColumns size={16} /> }, { v: 'map', label: <IconMap size={16} /> },
                  ]} />
                </span>
                <span className="toolbar-save">{SaveBtn}</span>
              </div>
            </div>
            {!loading && items.length === 0 && (
              <div className="empty">
                <span className="ic"><IconMoodEmpty size={34} /></span>
                <h3>{t.nothing}</h3>
                <p className="muted">{t.nothing_sub}</p>
                <button className="btn btn-ghost" style={{ marginTop: 20 }} onClick={() => apply(emptyFilters(f.deal, f.city))}>{t.reset}</button>
              </div>
            )}
            <div className="grid">
              {items.map((c) => <div key={c.id} data-reveal><ListingCard c={c} /></div>)}
              {loading && Array.from({ length: items.length ? 3 : 6 }, (_, i) => <CardSkeleton key={`s${i}`} />)}
            </div>
            <div ref={more} style={{ height: 1 }} />
          </main>
        )}

        {(view !== 'list' && (isDesk() || mobileMap)) && (
          <div className="map-split">
            <MapView f={f} onPolygon={(p) => apply({ ...f, polygon: p })} />
          </div>
        )}
      </div>

      <SearchDock deal={f.deal} nFilters={nFilters} map={view === 'map'}
        onDeal={(d) => apply({ ...f, deal: d, price_min: null, price_max: null })}
        onFilters={() => { setDraft(f); setSheet(true) }}
        onMap={() => setView(view === 'map' ? 'list' : 'map')}
        labels={{ rent: t.deal_rent, daily: t.deal_daily, sale: t.deal_sale, filters: t.filters, map: t.map, list: t.list }} />

      <Sheet open={sheet} onClose={() => setSheet(false)} title={t.filters}
        footer={<>
          <button className="btn btn-ghost" style={{ flex: 'none' }} onClick={() => setDraft(emptyFilters(draft.deal, draft.city))}>{t.clear}</button>
          <button className="btn btn-primary" onClick={() => { apply(draft); setSheet(false) }}>
            {draftCount == null ? t.apply : fmt(t.show_n, num(draftCount))}
          </button>
        </>}>
        <FilterPanel f={draft} set={setDraft} />
        <div style={{ paddingTop: 4 }}>{SaveBtn}</div>
      </Sheet>

      <Sheet open={loginSheet} onClose={() => setLoginSheet(false)} title={t.save_search}>
        <div style={{ textAlign: 'center', padding: '10px 4px 18px' }}>
          <span className="ic-box"><IconBrandTelegram size={34} /></span>
          <p className="muted" style={{ margin: '6px auto 22px', maxWidth: 340, lineHeight: 1.5 }}>{t.save_hint}. {t.login_sub}</p>
          <button className="btn btn-accent" style={{ width: '100%', height: 52 }} onClick={login} disabled={loginPending}>
            <IconBrandTelegram size={20} />{loginPending ? t.login_wait : t.login}
          </button>
        </div>
      </Sheet>
    </div>
  )
}

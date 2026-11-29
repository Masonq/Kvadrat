import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { useLocation, useNavigate } from 'react-router-dom'
import { IconAdjustmentsHorizontal, IconBell, IconBellCheck, IconBrandTelegram, IconChevronDown, IconMoodEmpty } from '@tabler/icons-react'
import { activeFilterCount, api, emptyFilters, filtersToQuery, queryToFilters, type Card, type City, type Deal, type Filters } from '../api'
import { useStore } from '../store'
import { Reel } from '../components/Reel'
import { ListingBody, peekDetail, prefetchDetail, useDetail } from '../components/ListingBody'
import { FilterPanel, useCount } from '../components/FilterPanel'
import { Sheet } from '../components/ui'
import { MapView } from '../components/MapView'
import { Logo } from '../components/ui'
import { DeskNav } from '../components/Chrome'
import { fmt } from '../i18n'
import { num, priceParts } from '../format'
import { pushHistory } from './Search'

const PAGE = 12
const SEEN_KEY = 'kv_seen'

function loadSeen(): Set<number> {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')) } catch { return new Set() }
}

export default function Feed() {
  const [uid] = useState(() => Math.random().toString(36).slice(2, 9)) // new per mount: React's useId repeats after a remount, so the pill flew in from the old page
  const { t, lang, user, login, loginPending, toast, city, setCity } = useStore()
  const loc = useLocation()
  const nav = useNavigate()
  const { f, sort } = useMemo(() => {
    if (loc.search.length > 1) return queryToFilters(loc.search)
    try {
      const saved = localStorage.getItem('kv_feed')
      if (saved) return queryToFilters(saved)
    } catch { /* */ }
    return { f: emptyFilters('rent', city), sort: 'new' }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.search])

  const [items, setItems] = useState<Card[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(0)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [mapOf, setMapOf] = useState<Card | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draft, setDraft] = useState<Filters>(f)
  const [loginSheet, setLoginSheet] = useState(false)
  const [savedId, setSavedId] = useState<number | null>(null)
  const seen = useRef(loadSeen())
  const [seenAtLoad] = useState(() => loadSeen())
  const feed = useRef<HTMLDivElement>(null)
  const draftCount = useCount(draft)
  const key = filtersToQuery(f, sort)
  const isDesk = typeof window !== 'undefined' && window.innerWidth > 960

  const apply = useCallback((nf: Filters, ns = sort) => {
    const qs = filtersToQuery(nf, ns)
    try { localStorage.setItem('kv_feed', qs) } catch { /* */ }
    nav(`/?${qs}`, { replace: true })
  }, [nav, sort])

  // first page whenever filters change
  useEffect(() => {
    setCity(f.city)
    setSavedId(null)
    setLoading(true)
    setActive(0)
    feed.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    const ac = new AbortController()
    api<{ items: Card[]; total: number; pages: number }>('/api/search', { body: { filters: f, sort, page: 1, limit: PAGE }, signal: ac.signal })
      .then((r) => { setItems(r.items.filter((c) => c.photos.length)); setTotal(r.total); setPages(r.pages); setPage(1); setActive(0); setLoading(false); requestAnimationFrame(() => feed.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })) })
      .catch((e) => { if (e.name !== 'AbortError') setLoading(false) })
    const tm = setTimeout(() => pushHistory(key), 1500)
    return () => { ac.abort(); clearTimeout(tm) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const loadMore = useCallback(() => {
    if (loading || page >= pages) return
    setLoading(true)
    api<{ items: Card[] }>('/api/search', { body: { filters: f, sort, page: page + 1, limit: PAGE } })
      .then((r) => {
        setItems((x) => {
          const have = new Set(x.map((c) => c.id))
          return [...x, ...r.items.filter((c) => c.photos.length && !have.has(c.id))]
        })
        setPage((p) => p + 1); setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [loading, page, pages, f, sort])

  // track the reel on screen
  useEffect(() => {
    const root = feed.current
    if (!root) return
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting && e.intersectionRatio > 0.6) {
          const i = Number((e.target as HTMLElement).dataset.idx)
          setActive(i)
        }
      }
    }, { root, threshold: [0.6] })
    root.querySelectorAll<HTMLElement>('.reel-wrap[data-idx]').forEach((el) => io.observe(el))
    // fallback: settle on the reel nearest to the viewport after scrolling stops
    let tm = 0
    const onScroll = () => {
      clearTimeout(tm)
      tm = window.setTimeout(() => {
        const wraps = root.querySelectorAll<HTMLElement>('.reel-wrap[data-idx]')
        const top = root.getBoundingClientRect().top
        let best = 0, bd = Infinity
        wraps.forEach((el) => { const d = Math.abs(el.getBoundingClientRect().top - top); if (d < bd) { bd = d; best = Number(el.dataset.idx) } })
        setActive(best)
      }, 120)
    }
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => { io.disconnect(); root.removeEventListener('scroll', onScroll); clearTimeout(tm) }
  }, [items])

  useEffect(() => {
    const c = items[active]
    if (c) {
      seen.current.add(c.id)
      if (seen.current.size % 5 === 0) {
        try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen.current].slice(-3000))) } catch { /* */ }
      }
    }
    if (active > items.length - 5) loadMore()
    // preload photos of the next reels
    items.slice(active + 1, active + 3).forEach((c) => c.photos.slice(0, 2).forEach((p) => { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = p }))
  }, [active, items, loadMore])

  // keyboard on desktop
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (filtersOpen || detailsOpen || (e.target as HTMLElement)?.closest('input,textarea,select')) return
      const el = feed.current
      if (!el) return
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); el.scrollBy({ top: el.clientHeight, behavior: 'smooth' }) }
      if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); el.scrollBy({ top: -el.clientHeight, behavior: 'smooth' }) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [filtersOpen, detailsOpen])

  const save = useCallback(async () => {
    if (!user) { setLoginSheet(true); return }
    try {
      const r = await api<{ id: number }>('/api/searches', { body: { filters: f } })
      setSavedId(r.id); toast(t.saved)
    } catch { toast(t.error) }
  }, [user, f, t, toast])

  useEffect(() => { if (user && loginSheet) { setLoginSheet(false); save() } }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  const cur = items[active] || null
  // always load the current reel's details (prefetch) so the sheet opens with content, and keep it during the close animation
  const { d: detail } = useDetail(cur?.id ?? null)
  useEffect(() => {
    if (!cur) return
    const tm = setTimeout(() => items.slice(active + 1, active + 2).forEach((c) => prefetchDetail(c.id, lang).catch(() => {})), 600)
    return () => clearTimeout(tm)
  }, [cur, active, items, lang])
  const nF = activeFilterCount(f)
  const dealLabel = (d: Deal) => t[`deal_${d}`]

  return (
    <div className="feed-page">
      <aside className="feed-rail">
        <Logo />
        <DeskNav />
      </aside>

      <div className="feed-col">
        <div className="feed-top">
          <button className="feed-city" onClick={() => apply({ ...f, city: (f.city === 'beograd' ? 'novi-sad' : 'beograd') as City, districts: [], polygon: [] })}>
            {f.city === 'beograd' ? t.city_beograd : t.city_novi_sad}<IconChevronDown size={14} />
          </button>
          <div className="feed-tabs">
            {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
              <button key={d} className={f.deal === d ? 'on' : ''} onClick={() => apply({ ...f, deal: d, price_min: null, price_max: null })}>
                {dealLabel(d)}{f.deal === d && <motion.i layoutId={`feed-tab-${uid}`} className="tabline" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
              </button>
            ))}
          </div>
          <button className="feed-filter" onClick={() => { setDraft(f); setFiltersOpen(true) }} aria-label={t.filters}>
            <IconAdjustmentsHorizontal size={22} />{nF > 0 && <i>{nF}</i>}
          </button>
        </div>

        <div className={`feed ${loading && page === 1 && items.length ? 'reloading' : ''}`} ref={feed} data-lenis-prevent>
          {items.map((c, i) => (
            <div key={c.id} className="reel-wrap" data-idx={i}>
              {Math.abs(i - active) <= 3 ? (
                <Reel c={c} full={peekDetail(c.id)?.photos} active={i === active} isNew={!seenAtLoad.has(c.id) && !!c.posted_at && Date.now() - new Date(c.posted_at).getTime() < 86400e3}
                  onDetails={() => setDetailsOpen(true)} onMap={() => setMapOf(c)} />
              ) : <div className="reel reel-ph" />}
            </div>
          ))}
          {!loading && items.length === 0 && (
            <div className="reel-wrap"><div className="reel feed-empty">
              <IconMoodEmpty size={44} />
              <h3>{t.nothing}</h3>
              <p>{t.nothing_sub}</p>
              <button className="btn btn-primary" onClick={() => apply(emptyFilters(f.deal, f.city))}>{t.reset}</button>
            </div></div>
          )}
          {!loading && items.length > 0 && page >= pages && (
            <div className="reel-wrap"><div className="reel feed-end">
              <h3>{t.r_end}</h3>
              <p>{t.save_hint}</p>
              <button className={`btn ${savedId ? 'btn-ghost' : 'btn-accent'}`} onClick={save}>{savedId ? <IconBellCheck size={18} /> : <IconBell size={18} />}{savedId ? t.saved : t.save_search}</button>
            </div></div>
          )}
          {loading && items.length === 0 && <div className="reel-wrap"><div className="reel reel-ph skeleton" /></div>}
        </div>
        {total != null && items.length > 0 && <div className="feed-count tnum">{active + 1} / {num(total)}</div>}
      </div>

      <aside className="feed-panel" data-lenis-prevent>
        {detail && cur && detail.id === cur.id ? <ListingBody d={detail} /> : <div className="lb"><div className="skeleton" style={{ height: 300 }} /></div>}
      </aside>

      {/* phones: details in a sheet (desktop shows them in the side panel) */}
      <Sheet open={detailsOpen && !isDesk} onClose={() => setDetailsOpen(false)} className="details-sheet"
        title={cur ? <span className="tnum">{priceParts(cur.price, cur.deal, t).main}<small> {priceParts(cur.price, cur.deal, t).per}</small></span> : ''}>
        {detail ? <ListingBody d={detail} noPrice /> : <div className="skeleton" style={{ height: 320, marginTop: 10 }} />}
      </Sheet>

      <Sheet open={!!mapOf} onClose={() => setMapOf(null)} title={mapOf ? (mapOf.district || t.on_map) : ''}>
        {mapOf?.lat && mapOf.lng && (
          <div className="lb-map" style={{ height: '56dvh' }}>
            <MapView f={f} single={{ lat: mapOf.lat, lng: mapOf.lng, exact: mapOf.geo_exact }} accent="#ff2d55" />
          </div>
        )}
        {mapOf && !mapOf.geo_exact && <p className="lb-hint left">{t.approx_geo}</p>}
      </Sheet>

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title={t.filters}
        footer={<>
          <button className="btn btn-ghost" style={{ flex: 'none' }} onClick={() => setDraft(emptyFilters(draft.deal, draft.city))}>{t.clear}</button>
          <button className="btn btn-primary" onClick={() => { apply(draft); setFiltersOpen(false) }}>
            {draftCount == null ? t.apply : fmt(t.show_n, num(draftCount))}
          </button>
        </>}>
        <FilterPanel f={draft} set={setDraft} />
        <div className="fgroup" style={{ display: 'grid', gap: 10, borderBottom: 0 }}>
          <div className="select">
            <select value={sort} onChange={(e) => apply(f, e.target.value)} aria-label={t.sort} style={{ width: '100%', height: 44 }}>
              {['new', 'price_asc', 'price_desc', 'price_m2', 'deal', 'm2_desc'].map((s) => <option key={s} value={s}>{t.sort}: {(t as any)[`sort_${s}`]}</option>)}
            </select>
            <IconChevronDown size={14} />
          </div>
          <button className={`btn ${savedId ? 'btn-ghost' : 'btn-accent'}`} onClick={save}>
            {savedId ? <IconBellCheck size={18} /> : <IconBell size={18} />}{savedId ? t.saved : t.save_search}
          </button>
          <p className="lb-hint left">{t.save_hint}</p>
        </div>
      </Sheet>

      <Sheet open={loginSheet} onClose={() => setLoginSheet(false)} title={t.save_search}>
        <div style={{ textAlign: 'center', padding: '10px 4px 18px' }}>
          <span className="ic-box"><IconBrandTelegram size={34} /></span>
          <p className="muted" style={{ margin: '14px auto 22px', maxWidth: 340, lineHeight: 1.5 }}>{t.save_hint}. {t.login_sub}</p>
          <button className="btn btn-accent" style={{ width: '100%', height: 52 }} onClick={login} disabled={loginPending}>
            <IconBrandTelegram size={20} />{loginPending ? t.login_wait : t.login}
          </button>
        </div>
      </Sheet>
    </div>
  )
}

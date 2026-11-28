import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  IconArrowLeft, IconArrowUpRight, IconHeart, IconHeartFilled, IconLanguage, IconPhoto, IconShare3, IconTrendingDown, IconTrendingUp, IconX,
} from '@tabler/icons-react'
import { api, type Detail } from '../api'
import { useStore } from '../store'
import { ago, floorLabel, num, priceParts, roomsLabel, sourceFull, sourceName, titleOf } from '../format'
import { fmt } from '../i18n'
import { ListingCard } from '../components/ListingCard'
import { MapView } from '../components/MapView'
import { lockScroll, scrollTop, useReveal } from '../motion'
import { openExternal, tg } from '../tg'
import { Footer } from '../components/Chrome'

function Spark({ h }: { h: { t: string; p: number }[] }) {
  const pts = h.filter((x) => x.p)
  if (pts.length < 2) return null
  const xs = pts.map((x) => new Date(x.t).getTime())
  const ys = pts.map((x) => x.p)
  const [x0, x1] = [Math.min(...xs), Math.max(...xs) + 1]
  const [y0, y1] = [Math.min(...ys) * 0.97, Math.max(...ys) * 1.03]
  const W = 600, H = 90
  const P = pts.map((p, i) => [((xs[i] - x0) / (x1 - x0)) * W, H - ((p.p - y0) / (y1 - y0)) * H])
  const d = P.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${W},${P[P.length - 1][1]}`
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <defs><linearGradient id="sg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8b7bff" stopOpacity=".35" /><stop offset="1" stopColor="#8b7bff" stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${W},${H} L0,${H} Z`} fill="url(#sg)" />
      <path d={d} fill="none" stroke="#b3a8ff" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function Viewer({ photos, start, onClose }: { photos: string[]; start: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(start)
  useEffect(() => {
    lockScroll(true)
    requestAnimationFrame(() => ref.current?.scrollTo({ left: start * (ref.current?.clientWidth || 0) }))
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') ref.current?.scrollBy({ left: ref.current.clientWidth, behavior: 'smooth' })
      if (e.key === 'ArrowLeft') ref.current?.scrollBy({ left: -ref.current.clientWidth, behavior: 'smooth' })
    }
    window.addEventListener('keydown', k)
    return () => { lockScroll(false); window.removeEventListener('keydown', k) }
  }, [start, onClose])
  return (
    <motion.div className="viewer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="viewer-top">
        <span className="tnum muted">{i + 1} / {photos.length}</span>
        <button className="icon-btn" onClick={onClose} aria-label="close"><IconX size={20} /></button>
      </div>
      <div className="lcard-slides" ref={ref} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((p, k) => <img key={k} src={p} alt="" referrerPolicy="no-referrer" loading={Math.abs(k - start) < 2 ? 'eager' : 'lazy'} />)}
      </div>
    </motion.div>
  )
}

export default function Listing() {
  const { id } = useParams()
  const nav = useNavigate()
  const { t, lang, favs, toggleFav, toast } = useStore()
  const [d, setD] = useState<Detail | null>(null)
  const [err, setErr] = useState(false)
  const [viewer, setViewer] = useState<number | null>(null)
  const [slide, setSlide] = useState(0)
  const [showTr, setShowTr] = useState(false)
  const [tr, setTr] = useState<{ title: string; description: string } | null>(null)
  const [trLoading, setTrLoading] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollTop()
    setD(null); setErr(false); setShowTr(false); setTr(null); setExpanded(false); setSlide(0)
    api<Detail>(`/api/listings/${id}?lang=${lang}`).then((x) => {
      setD(x)
      if (x.translation) { setTr(x.translation); setShowTr(true) }
    }).catch(() => setErr(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // Telegram back button
  useEffect(() => {
    const w = tg()
    if (!w?.initData || !w.BackButton) return
    const back = () => nav(-1)
    w.BackButton.show(); w.BackButton.onClick(back)
    return () => { w.BackButton?.offClick(back); w.BackButton?.hide() }
  }, [nav])

  useReveal(root, [d])

  const translate = async () => {
    if (tr) { setShowTr((v) => !v); return }
    setTrLoading(true)
    try {
      const r = await api<{ title: string; description: string }>(`/api/listings/${id}/translate?lang=${lang}`, { method: 'POST' })
      setTr(r); setShowTr(true)
    } catch { toast(t.error) }
    setTrLoading(false)
  }

  const share = async () => {
    const url = `${location.origin}/l/${id}`
    try {
      if (navigator.share) await navigator.share({ url, title: d?.title || 'Kvadrat' })
      else { await navigator.clipboard.writeText(url); toast(t.copied) }
    } catch { /* cancelled */ }
  }

  if (err) return <div className="page lp wrap"><div className="empty"><h3>{t.error}</h3><Link className="btn btn-ghost" to="/">{t.back}</Link></div></div>
  if (!d) return (
    <div className="page lp wrap">
      <div className="skeleton lp-gallery" style={{ display: 'block' }} />
      <div className="skeleton" style={{ height: 40, width: '50%', marginTop: 30, borderRadius: 10 }} />
      <div className="skeleton" style={{ height: 18, width: '30%', marginTop: 14, borderRadius: 8 }} />
    </div>
  )

  const { main, per } = priceParts(d.price, d.deal, t)
  const fav = favs.has(d.id)
  const photos = d.photos.length ? d.photos : []
  const delta = d.market_delta
  const desc = showTr && tr ? tr.description : d.description
  const src = sourceName(d)
  const facts = [
    [roomsLabel(d.rooms, t), t.rooms],
    [d.m2 ? `${d.m2} ${t.m2}` : null, t.area_m2.split(',')[0]],
    [floorLabel(d, t), t.floor],
    [d.price_m2 ? `€ ${num(d.price_m2)}` : d.furnished ? t[`furn_${d.furnished as 'yes'}`] : null, d.price_m2 ? t.per_m2 : t.furnished],
  ].filter(([v]) => v) as [string, string][]
  const yn = (v: boolean | null) => (v == null ? null : v ? t.yes : t.no)
  const specs = [
    [t.furnished, d.furnished ? t[`furn_${d.furnished as 'yes'}`] : null],
    [t.elevator, yn(d.elevator)], [t.terrace, yn(d.terrace)], [t.parking, yn(d.parking)], [t.ac, yn(d.ac)],
    [t.pets, d.deal !== 'sale' ? yn(d.pets) : null], [t.heating, d.heating ? t.heat[d.heating] || d.heating : null], [t.deposit, d.deposit ? `€ ${num(d.deposit)}` : null],
    [t.source, sourceFull(d)], [t.posted, ago(d.posted_at, t)],
  ].filter(([, v]) => v) as [string, string][]
  const pos = delta == null ? 50 : Math.max(4, Math.min(96, 50 + delta * 1.6))

  const priceBlock = (
    <>
            <div className="lp-price tnum">{main}<small> {per}</small></div>
            {d.price_m2 && <div className="muted tnum" style={{ marginTop: 8 }}>{num(d.price_m2)} {t.per_m2}</div>}
            {delta != null && (
              <div className="market">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                  {delta <= -3 ? <IconTrendingDown size={18} color="var(--good)" /> : delta >= 3 ? <IconTrendingUp size={18} color="var(--bad)" /> : null}
                  {delta <= -3 ? fmt(t.below_pct, Math.abs(Math.round(delta))) : delta >= 3 ? fmt(t.above_pct, Math.round(delta)) : t.market_ok}
                </div>
                <div className="market-bar"><i style={{ left: `${pos}%` }} /></div>
                {d.district_median_m2 && (
                  <div className="market-legend"><span>{t.district_median} {d.district}</span><span className="tnum">€ {num(d.district_median_m2)} {t.per_m2}</span></div>
                )}
              </div>
            )}
    </>
  )

  return (
    <div className="page lp" ref={root}>
      <div className="wrap lp-page-pad">
        {/* mobile swipe gallery */}
        <div className="lp-swipe">
          <div className="lp-swipe-top">
            <button className="icon-btn" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} aria-label={t.back}><IconArrowLeft size={20} /></button>
            <span style={{ flex: 1 }} />
            <button className="icon-btn" onClick={share} aria-label={t.share}><IconShare3 size={19} /></button>
            <button className="icon-btn" onClick={() => toggleFav(d.id)} aria-label={t.favorites} style={fav ? { color: 'var(--accent-2)' } : undefined}>
              {fav ? <IconHeartFilled size={19} /> : <IconHeart size={19} />}
            </button>
          </div>
          <div className="lcard-slides" style={{ height: '100%' }} onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
            {photos.map((p, i) => <img key={i} src={p} alt="" referrerPolicy="no-referrer" onClick={() => setViewer(i)} loading={i < 2 ? 'eager' : 'lazy'} />)}
          </div>
          {photos.length > 1 && <span className="badge badge-glass counter tnum">{slide + 1} / {photos.length}</span>}
        </div>

        {/* desktop mosaic */}
        <div className={`lp-gallery g${photos.length >= 5 ? 5 : photos.length >= 3 ? 3 : 1}`}>
          {photos.slice(0, photos.length >= 5 ? 5 : photos.length >= 3 ? 3 : 1).map((p, i) => (
            <button key={i} onClick={() => setViewer(i)}>
              <img src={p} alt="" referrerPolicy="no-referrer" />
            </button>
          ))}
          {photos.length > 1 && <button className="btn btn-primary btn-sm more" onClick={() => setViewer(0)}><IconPhoto size={16} />{fmt(t.photos_n, photos.length)}</button>}
        </div>

        <div className="lp-grid">
          <div>
            {!d.active && <div className="badge badge-accent" style={{ marginBottom: 14, height: 30 }}>{t.gone}</div>}
            <h1>{titleOf(d, t)}</h1>
            <div className="lp-sub">
              <span>{[d.district, d.area !== d.district ? d.area : null, d.address].filter(Boolean).join(', ')}</span>
              <span className="dim">· {ago(d.posted_at, t)}</span>
            </div>
            <div className="desk-hide lp-mprice">{priceBlock}</div>
            <div className="facts" data-reveal>
              {facts.map(([v, l]) => <div key={l}><b className="tnum">{v}</b><span>{l}</span></div>)}
            </div>

            {d.description && (
              <div className="lp-block" data-reveal>
                <h2>
                  {t.description}
                  {(d.can_translate || tr) && (
                    <button className="btn btn-ghost btn-sm" onClick={translate} disabled={trLoading}>
                      <IconLanguage size={16} />{trLoading ? t.translating : showTr ? t.original : t.translate}
                    </button>
                  )}
                </h2>
                <p className={`lp-desc ${!expanded && (desc?.length || 0) > 600 ? 'clamp' : ''}`}>{desc}</p>
                {!expanded && (desc?.length || 0) > 600 && <button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={() => setExpanded(true)}>{t.show_more}</button>}
              </div>
            )}

            <div className="lp-block" data-reveal>
              <h2>{t.specs}</h2>
              <div className="specs">{specs.map(([k, v]) => <div key={k}><span>{k}</span><b style={{ fontWeight: 500 }}>{v}</b></div>)}</div>
            </div>

            {d.lat && d.lng && (
              <div className="lp-block" data-reveal>
                <h2>{t.on_map}</h2>
                <div className="lp-minimap">
                  <MapView f={{ deal: d.deal, city: d.city, districts: [], rooms: [], furnished: [], polygon: [] }}
                    single={{ lat: d.lat, lng: d.lng, exact: d.geo_exact }} />
                </div>
                {!d.geo_exact && <p className="dim" style={{ fontSize: 13, marginTop: 10 }}>{t.approx_geo}</p>}
              </div>
            )}

            {d.price_history.length >= 2 && (
              <div className="lp-block" data-reveal>
                <h2>{t.price_history}</h2>
                <Spark h={d.price_history} />
                <div className="market-legend tnum" style={{ marginTop: 8 }}>
                  <span>€ {num(d.price_history[0].p)}</span><span>€ {num(d.price!)}</span>
                </div>
              </div>
            )}
          </div>

          <aside className="lp-aside" data-reveal>
            <div className="mob-hide">{priceBlock}</div>
            <div className="lp-actions">
              <button className="btn btn-primary" onClick={() => openExternal(d.url)}>{fmt(t.open_source, src)}<IconArrowUpRight size={17} /></button>
            </div>
            <div className="lp-actions" style={{ marginTop: 10 }}>
              <button className="btn btn-ghost" onClick={() => toggleFav(d.id)} style={fav ? { color: 'var(--accent-2)' } : undefined}>
                {fav ? <IconHeartFilled size={18} /> : <IconHeart size={18} />}{t.favorites}
              </button>
              <button className="btn btn-ghost" onClick={share}><IconShare3 size={18} />{t.share}</button>
            </div>
            <p className="dim" style={{ fontSize: 13, marginTop: 14, textAlign: 'center' }}>{t.contact_hint}</p>
            {d.also_on.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <span className="flabel">{t.also_on}</span>
                <div className="also">
                  {d.also_on.map((o, i) => (
                    <a key={i} href={o.url} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); openExternal(o.url) }}>
                      <span>{sourceFull(o)}</span><span className="tnum muted">€ {num(o.price)} <IconArrowUpRight size={14} /></span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>

        {d.similar.length > 0 && (
          <section className="section" style={{ paddingTop: 64 }}>
            <div className="section-head"><h2 className="h2" style={{ fontSize: 'clamp(26px,3vw,40px)' }}>{t.similar}</h2></div>
            <div className="rail" data-lenis-prevent-wheel>{d.similar.map((c) => <div key={c.id}><ListingCard c={c} /></div>)}</div>
          </section>
        )}
      </div>

      <div className="lp-mobile-cta">
        <button className="btn btn-primary" onClick={() => openExternal(d.url)}>{fmt(t.open_source, src)}<IconArrowUpRight size={17} /></button>
      </div>

      <AnimatePresence>{viewer != null && <Viewer photos={photos} start={viewer} onClose={() => setViewer(null)} />}</AnimatePresence>
      <Footer />
    </div>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  IconArrowUpRight, IconBuilding, IconHeart, IconHeartFilled, IconLanguage, IconMapPin, IconRuler2, IconShare3, IconStairs,
  IconTrendingDown, IconTrendingUp, IconArmchair, IconBrandTelegram, IconBrandWhatsapp, IconPhone, IconMessageCircle, IconRosette, IconDownload, IconChevronRight, IconFlag, IconCheck,
} from '@tabler/icons-react'
import { api, type Detail } from '../api'
import { useStore } from '../store'
import { ago, floorLabel, num, placeLine, priceParts, roomsLabel, sourceFull, sourceName, titleOf } from '../format'
import { fmt } from '../i18n'
import { openExternal } from '../tg'
import { MapView } from './MapView'
import { useT2 } from '../i18n2'
import { trackView } from '../track'
import { Sheet } from './ui'
import type { Contacts, Owner } from '../api'

const cache = new Map<number, Detail>()
const inflight = new Map<string, Promise<Detail>>()

/** Already-loaded details (no request). */
export const peekDetail = (id: number) => cache.get(id)

/** Warm the detail cache so «Подробнее» opens instantly. */
export function prefetchDetail(id: number, lang: string) {
  if (cache.has(id)) return Promise.resolve(cache.get(id)!)
  const k = `${id}:${lang}`
  if (!inflight.has(k)) inflight.set(k, api<Detail>(`/api/listings/${id}?lang=${lang}`).then((x) => { cache.set(id, x); return x }).finally(() => inflight.delete(k)))
  return inflight.get(k)!
}

/** Mounts heavy children (maps) only once they are near the viewport and the UI is idle. */
function Lazy({ children, h }: { children: ReactNode; h: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || on) return
    let t = 0
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { t = window.setTimeout(() => setOn(true), 120); io.disconnect() }
    }, { rootMargin: '120px' })
    io.observe(el)
    return () => { io.disconnect(); clearTimeout(t) }
  }, [on])
  return <div ref={ref} style={{ height: '100%', minHeight: h }}>{on ? children : <div className="lazy-ph" style={{ height: '100%' }} />}</div>
}

export function useDetail(id: number | null) {
  const { lang } = useStore()
  const [d, setD] = useState<Detail | null>(id ? cache.get(id) || null : null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    if (!id) { setD(null); return }
    setErr(false)
    const hit = cache.get(id)
    setD(hit || null)
    if (hit) return
    let live = true
    prefetchDetail(id, lang).then((x) => { if (live) setD(x) }).catch(() => { if (live) setErr(true) })
    return () => { live = false }
  }, [id, lang])
  return { d, err }
}

export function shareListing(id: number, title: string, toast: (s: string) => void, copied: string) {
  const url = `${location.origin}/l/${id}?src=share`
  if (navigator.share) navigator.share({ url, title }).catch(() => {})
  else navigator.clipboard?.writeText(url).then(() => toast(copied)).catch(() => {})
}

function Spark({ h }: { h: { t: string; p: number }[] }) {
  const pts = h.filter((x) => x.p)
  if (pts.length < 2) return null
  const xs = pts.map((x) => new Date(x.t).getTime())
  const ys = pts.map((x) => x.p)
  const [x0, x1] = [Math.min(...xs), Math.max(...xs) + 1]
  const [y0, y1] = [Math.min(...ys) * 0.97, Math.max(...ys) * 1.03]
  const W = 600, H = 80
  const P = pts.map((p, i) => [((xs[i] - x0) / (x1 - x0)) * W, H - ((p.p - y0) / (y1 - y0)) * H])
  const d = P.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${W},${P[P.length - 1][1]}`
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <defs><linearGradient id="sg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff2d55" stopOpacity=".35" /><stop offset="1" stopColor="#ff2d55" stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${W},${H} L0,${H} Z`} fill="url(#sg)" />
      <path d={d} fill="none" stroke="#ff6b88" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

const tgUrl = (v: string) => (/^https?:/.test(v) ? v : `https://t.me/${v.replace(/^@/, '').replace(/^t\.me\//, '')}`)
const digits = (v: string) => v.replace(/[^\d+]/g, '')

/** Contact buttons for flats posted directly on Kvadrat. Each tap is counted for the owner's stats. */
function ContactBtns({ id, c }: { id: number; c: Contacts }) {
  const t2 = useT2()
  const hit = () => { api(`/api/listings/${id}/contact`, { method: 'POST' }).catch(() => {}) }
  const go = (url: string) => { hit(); url.startsWith('tel:') ? (location.href = url) : openExternal(url) }
  const b: { k: string; i: typeof IconPhone; l: string; u: string }[] = []
  if (c.telegram) b.push({ k: 'tg', i: IconBrandTelegram, l: t2.write_tg, u: tgUrl(c.telegram) })
  if (c.whatsapp) b.push({ k: 'wa', i: IconBrandWhatsapp, l: t2.write_wa, u: `https://wa.me/${digits(c.whatsapp).replace('+', '')}` })
  if (c.viber) b.push({ k: 'vb', i: IconMessageCircle, l: t2.write_viber, u: `viber://chat?number=${encodeURIComponent(digits(c.viber))}` })
  if (c.phone) b.push({ k: 'ph', i: IconPhone, l: t2.call, u: `tel:${digits(c.phone)}` })
  if (!b.length) return null
  return (
    <div className={`lb-contacts n${Math.min(b.length, 4)}`}>
      {b.map((x, i) => (
        <button key={x.k} className={`btn ${i === 0 ? 'btn-accent' : 'btn-ghost'} c-${x.k}`} onClick={() => go(x.u)}><x.i size={19} />{x.l}</button>
      ))}
    </div>
  )
}

function OwnerCard({ o }: { o: Owner }) {
  const t2 = useT2()
  const name = o.agency || o.name || (o.username ? `@${o.username}` : '—')
  const inner = (
    <>
      <span className="avatar">{o.avatar ? <img src={o.avatar} alt="" /> : name.replace('@', '').slice(0, 1).toUpperCase()}</span>
      <div className="grow">
        <b>{name}{o.partner && <span className="badge-partner"><IconRosette size={13} />{t2.partner_badge}</span>}</b>
        <span>{o.role === 'agent' ? t2.role_agent : t2.role_owner}</span>
      </div>
      {o.slug && <span className="lb-owner-all">{t2.all_by}<IconChevronRight size={16} /></span>}
    </>
  )
  return o.slug ? <Link to={`/a/${o.slug}`} className="lb-owner">{inner}</Link> : <div className="lb-owner">{inner}</div>
}

/** Ready-made images for Stories / channel posts — the free-advertising loop. */
function ShareImages({ id }: { id: number }) {
  const t2 = useT2()
  const { lang } = useStore()
  const dl = (f: 'story' | 'square') => {
    const a = document.createElement('a')
    a.href = `/api/listings/${id}/card.png?f=${f}&lang=${lang}`
    a.download = `kvadrat-${id}-${f}.png`
    document.body.appendChild(a); a.click(); a.remove()
  }
  return (
    <section className="lb-sec">
      <h2>{t2.share_imgs}</h2>
      <div className="lb-shareimg">
        <button onClick={() => dl('story')}><span className="si si-story" /><b>{t2.story}</b><IconDownload size={16} /></button>
        <button onClick={() => dl('square')}><span className="si si-square" /><b>{t2.square}</b><IconDownload size={16} /></button>
      </div>
    </section>
  )
}

const REASONS = ['scam', 'gone', 'price', 'photos', 'agent', 'other'] as const

/** «Report» — anyone can flag a listing; three scam/gone reports hide it until an admin looks. */
function ReportSheet({ id, open, onClose }: { id: number; open: boolean; onClose: () => void }) {
  const t2 = useT2()
  const { toast } = useStore()
  const [r, setR] = useState<string | null>(null)
  const [txt, setTxt] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setR(null); setTxt('') } }, [open])
  const send = async () => {
    if (!r) return
    setBusy(true)
    await api(`/api/listings/${id}/report`, { body: { reason: r, text: txt } }).catch(() => {})
    setBusy(false)
    onClose()
    toast(t2.rep_thanks)
  }
  return (
    <Sheet open={open} onClose={onClose} title={t2.rep_title}
      footer={<button className="btn btn-primary" style={{ width: '100%' }} disabled={!r || busy} onClick={send}>{t2.rep_send}</button>}>
      <div className="rep">
        {REASONS.map((k) => (
          <button key={k} type="button" className={`rep-opt ${r === k ? 'on' : ''}`} onClick={() => setR(k)}>
            <span className="rep-dot">{r === k && <IconCheck size={14} stroke={3} />}</span>{t2[`rep_${k}` as 'rep_scam']}
          </button>
        ))}
        <textarea className="input" rows={3} placeholder={t2.rep_ph} value={txt} onChange={(e) => setTxt(e.target.value)} />
      </div>
    </Sheet>
  )
}

/** Everything about one apartment below its photos. Used in the feed sheet, the desktop side panel and /l/:id. */
export function ListingBody({ d, showMap = true, noPrice = false }: { d: Detail; showMap?: boolean; noPrice?: boolean }) {
  const { t, lang, favs, toggleFav, toast, user } = useStore()
  const direct = !!d.direct
  const mine = !!user && !!d.owner && d.owner.id === user.id
  const t2 = useT2()
  const [rep, setRep] = useState(false)
  useEffect(() => { if (d.direct && !mine) trackView(d.id) }, [d.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const [tr, setTr] = useState(d.translation || null)
  const [showTr, setShowTr] = useState(!!d.translation)
  const [trLoading, setTrLoading] = useState(false)
  const [more, setMore] = useState(false)
  useEffect(() => { setTr(d.translation || null); setShowTr(!!d.translation); setMore(false) }, [d.id, d.translation])

  const { main, per } = priceParts(d.price, d.deal, t)
  const fav = favs.has(d.id)
  const delta = d.market_delta
  const desc = showTr && tr ? tr.description : d.description
  const yn = (v: boolean | null) => (v == null ? null : v ? t.yes : t.no)
  const facts = [
    { i: IconStairs, v: floorLabel(d, t) },
    { i: IconArmchair, v: d.furnished ? t[`furn_${d.furnished as 'yes'}`] : null },
    { i: IconRuler2, v: d.price_m2 ? `${num(d.price_m2)} ${t.per_m2}` : null },
    { i: IconBuilding, v: d.advertiser === 'owner' ? t.owner : d.advertiser === 'agency' ? t.agency : null },
  ].filter((f) => f.v)
  const specs = [
    [t.elevator, yn(d.elevator)], [t.terrace, yn(d.terrace)], [t.parking, yn(d.parking)], [t.ac, yn(d.ac)],
    [t.pets, d.deal !== 'sale' ? yn(d.pets) : null], [t.heating, d.heating ? t.heat[d.heating] || d.heating : null],
    [t.deposit, d.deposit ? `€ ${num(d.deposit)}` : null], [t.source, sourceFull(d)], [t.posted, ago(d.posted_at, t)],
  ].filter(([, v]) => v) as [string, string][]
  const pos = delta == null ? 50 : Math.max(4, Math.min(96, 50 + delta * 1.6))

  const translate = async () => {
    if (tr) { setShowTr((v) => !v); return }
    setTrLoading(true)
    try {
      const r = await api<{ title: string; description: string }>(`/api/listings/${d.id}/translate?lang=${lang}`, { method: 'POST' })
      setTr(r); setShowTr(true)
    } catch { toast(t.error) }
    setTrLoading(false)
  }

  return (
    <div className="lb">
      {!d.active && <div className="lb-gone">{t.gone}</div>}
      {!noPrice && <div className="lb-price tnum">{main}<small>{per}</small></div>}
      <h1 className={`lb-title ${noPrice ? 'first' : ''}`}>{titleOf(d, t)}</h1>
      <div className="lb-place"><IconMapPin size={16} />{[placeLine(d), d.address].filter(Boolean).join(', ') || '—'}<span className="dim"> · {ago(d.posted_at, t)}</span></div>

      {facts.length > 0 && (
        <div className="lb-facts">
          {facts.map((f, i) => <span key={i}><f.i size={17} stroke={1.7} />{f.v}</span>)}
        </div>
      )}

      {delta != null && (
        <div className="lb-market">
          <div className="lb-market-h">
            {delta <= -3 ? <IconTrendingDown size={18} color="var(--good)" /> : delta >= 3 ? <IconTrendingUp size={18} color="var(--bad)" /> : null}
            <b>{delta <= -3 ? fmt(t.below_pct, Math.abs(Math.round(delta))) : delta >= 3 ? fmt(t.above_pct, Math.round(delta)) : t.market_ok}</b>
            {d.price_m2 ? <span className="tnum">{num(d.price_m2)} {t.per_m2}</span> : null}
          </div>
          <div className="market-bar"><i style={{ left: `${pos}%` }} /></div>
          {d.district_median_m2 && <div className="market-legend"><span>{t.district_median} · {d.district}</span><span className="tnum">{num(d.district_median_m2)} {t.per_m2}</span></div>}
        </div>
      )}

      {direct && d.owner && <OwnerCard o={d.owner} />}
      {direct && d.contacts && <ContactBtns id={d.id} c={d.contacts} />}
      <div className={`lb-actions ${direct ? 'direct' : ''}`}>
        {!direct && <button className="btn btn-accent" onClick={() => openExternal(d.url)}><span className="ell">{fmt(t.open_source, sourceName(d))}</span><IconArrowUpRight size={17} /></button>}
        <button className={`icon-btn lb-fav ${fav ? 'on' : ''}`} onClick={() => toggleFav(d.id)} aria-label={t.favorites}>{fav ? <IconHeartFilled size={20} /> : <IconHeart size={20} />}</button>
        <button className="icon-btn lb-share" onClick={() => shareListing(d.id, titleOf(d, t), toast, t.copied)} aria-label={t.share}><IconShare3 size={20} /></button>
      </div>
      <ReportSheet id={d.id} open={rep} onClose={() => setRep(false)} />
      {!direct && <p className="lb-hint">{t.contact_hint}</p>}

      {d.description && (
        <section className="lb-sec">
          <h2>{t.description}
            {(d.can_translate || tr) && (
              <button className="lb-link" onClick={translate} disabled={trLoading}><IconLanguage size={16} />{trLoading ? t.translating : showTr ? t.original : t.translate}</button>
            )}
          </h2>
          <p className={`lb-desc ${!more && (desc?.length || 0) > 420 ? 'clamp' : ''}`}>{desc}</p>
          {!more && (desc?.length || 0) > 420 && <button className="lb-link" onClick={() => setMore(true)}>{t.show_more}</button>}
        </section>
      )}

      {specs.length > 0 && (
        <section className="lb-sec">
          <h2>{t.specs}</h2>
          <div className="lb-specs">{specs.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
        </section>
      )}

      {showMap && d.lat && d.lng && (
        <section className="lb-sec">
          <h2>{t.on_map}</h2>
          <div className="lb-map">
            <Lazy h={240}><MapView f={{ deal: d.deal, city: d.city, districts: [], rooms: [], furnished: [], polygon: [] }} single={{ lat: d.lat, lng: d.lng, exact: d.geo_exact }} accent="#ff2d55" /></Lazy>
          </div>
          {!d.geo_exact && <p className="lb-hint left">{t.approx_geo}</p>}
        </section>
      )}

      {(direct || mine || user?.partner) && d.active && <ShareImages id={d.id} />}

      {d.price_history.length >= 2 && (
        <section className="lb-sec">
          <h2>{t.price_history}</h2>
          <Spark h={d.price_history} />
          <div className="market-legend tnum"><span>€ {num(d.price_history[0].p)}</span><span>€ {num(d.price!)}</span></div>
        </section>
      )}

      {d.also_on.length > 0 && (
        <section className="lb-sec">
          <h2>{t.also_on}</h2>
          <div className="also">
            {d.also_on.map((o, i) => (
              <a key={i} href={o.url} onClick={(e) => { e.preventDefault(); openExternal(o.url) }}>
                <span>{sourceFull(o)}</span><span className="tnum muted">€ {num(o.price)} <IconArrowUpRight size={14} /></span>
              </a>
            ))}
          </div>
        </section>
      )}

      {d.similar.length > 0 && (
        <section className="lb-sec">
          <h2>{t.similar}</h2>
          <div className="lb-similar">
            {d.similar.map((s) => (
              <Link key={s.id} to={`/l/${s.id}`} className="lb-sim">
                {s.photos[0] && <img src={s.photos[0]} alt="" referrerPolicy="no-referrer" loading="lazy" />}
                <b className="tnum">{priceParts(s.price, s.deal, t).main}</b>
                <span>{[roomsLabel(s.rooms, t), s.m2 ? `${s.m2} ${t.m2}` : null].filter(Boolean).join(' · ')}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {!mine && <button className="lb-report" onClick={() => setRep(true)}><IconFlag size={16} />{t2.rep_title}</button>}
    </div>
  )
}

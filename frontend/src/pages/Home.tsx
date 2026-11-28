import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconAdjustmentsHorizontal, IconArrowRight, IconArrowUpRight, IconBolt, IconBrandTelegram, IconMapPin, IconSearch, IconShieldCheck, IconBell } from '@tabler/icons-react'
import { api, emptyFilters, filtersToQuery, type Card, type City, type Deal } from '../api'
import { useStore } from '../store'
import { Counter, gsap, Magnetic, reduced, ScrollTrigger, SplitWords, useReveal } from '../motion'
import { CardSkeleton, HeartBtn, ListingCard } from '../components/ListingCard'
import { DropChip } from '../components/ui'
import { Footer } from '../components/Chrome'
import { ROOM_OPTS } from '../components/FilterPanel'
import { num, priceParts, roomsShort } from '../format'
import { fmt, plural } from '../i18n'
import hero from '../assets/img/hero.webp'
import heroM from '../assets/img/hero-m.webp'
import { districtImages } from '../images'

interface HomeData {
  total: number; today: number; sources: number; fresh: Card[]; deals: Card[]
  districts: { name: string; count: number; median_m2: number | null; median_price: number }[]
}

const PRICE_STEPS: Record<Deal, number[]> = {
  rent: [400, 600, 800, 1000, 1500, 2000], daily: [40, 60, 80, 120, 200], sale: [80000, 120000, 180000, 250000, 400000],
}

export default function Home() {
  const { t, lang, city, setCity } = useStore()
  const nav = useNavigate()
  const [deal, setDeal] = useState<Deal>('rent')
  const [rooms, setRooms] = useState<number[]>([])
  const [pmax, setPmax] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [data, setData] = useState<HomeData | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setData(null)
    const ac = new AbortController()
    api<HomeData>(`/api/home?city=${city}&deal=${deal}`, { signal: ac.signal }).then(setData).catch(() => {})
    return () => ac.abort()
  }, [city, deal])

  const go = (extra: Partial<ReturnType<typeof emptyFilters>> = {}, view?: string) => {
    const f = { ...emptyFilters(deal, city), rooms, price_max: pmax, q: q.trim(), ...extra }
    nav(`/search?${filtersToQuery(f)}${view ? `&view=${view}` : ''}`)
  }

  // hero: intro animation everywhere; scroll-linked parallax only on desktop.
  // On phones the scroll runs on a separate thread and the address bar resizes the viewport,
  // so per-frame transforms from JS lag behind the finger and make the photo jitter.
  useLayoutEffect(() => {
    if (reduced()) return
    const ctx = gsap.context(() => {
      gsap.fromTo('.hero-media', { scale: 1.12 }, { scale: 1, duration: 2.2, ease: 'expo.out', clearProps: 'transform' })
      gsap.from('.hero h1 .line > span', { yPercent: 115, rotate: 3, duration: 1.3, ease: 'expo.out', stagger: 0.1, delay: 0.1 })
      gsap.from('.hero-anim', { y: 26, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.08, delay: 0.45 })
    }, root)
    const mm = gsap.matchMedia()
    mm.add('(hover: hover) and (pointer: fine)', () => {
      gsap.to('.hero-media', { yPercent: 16, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } })
      gsap.to('.hero-content', { y: -90, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 30%', scrub: true } })
    })
    return () => { ctx.revert(); mm.revert() }
  }, [])

  // pinned horizontal districts (desktop)
  useLayoutEffect(() => {
    if (!data || reduced()) return
    const mm = gsap.matchMedia()
    mm.add('(min-width: 861px) and (hover: hover)', () => {
      gsap.to('.float-wrap', { yPercent: -120, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } })
      const track = document.querySelector<HTMLElement>('.districts-track')
      const pin = document.querySelector<HTMLElement>('.districts-section')
      if (!track || !pin) return
      const dist = () => Math.max(0, track.scrollWidth - window.innerWidth)
      if (dist() < 40) return
      gsap.to(track, {
        x: () => -dist(), ease: 'none',
        scrollTrigger: { trigger: pin, start: 'top top', end: () => `+=${dist()}`, pin: true, scrub: 0.8, invalidateOnRefresh: true, anticipatePin: 1 },
      })
      gsap.utils.toArray<HTMLElement>('.dcard img').forEach((im) => {
        gsap.fromTo(im, { xPercent: -6 }, { xPercent: 6, ease: 'none', scrollTrigger: { trigger: pin, start: 'top top', end: () => `+=${dist()}`, scrub: true } })
      })
    })
    // stacked cards: previous card shrinks as the next one slides over it (desktop; phones keep plain sticky stacking)
    mm.add('(hover: hover) and (pointer: fine)', () => {
      const cards = gsap.utils.toArray<HTMLElement>('.stack-card')
      cards.forEach((c, i) => {
        if (i === cards.length - 1) return
        gsap.to(c, { scale: 0.92, opacity: 0.45, ease: 'none', scrollTrigger: { trigger: cards[i + 1], start: 'top 85%', end: 'top 25%', scrub: true } })
      })
    })
    requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => mm.revert()
  }, [data])

  useReveal(root, [data])

  const districts = (data?.districts || []).slice(0, 8)
  const dImgs = districtImages(city, districts.map((d) => d.name))
  const feat = data?.fresh.find((c) => c.photos.length && c.price) || null
  const fp = feat ? priceParts(feat.price, feat.deal, t) : null
  const cityLabel = (c: City) => (c === 'beograd' ? t.city_beograd : t.city_novi_sad)

  return (
    <div ref={root} className="page home">
      {/* ------------------------------------------------ HERO */}
      <section className="hero">
        <div className="hero-media">
          <picture>
            <source media="(max-width: 860px)" srcSet={heroM} />
            <img src={hero} alt="" fetchPriority="high" />
          </picture>
        </div>
        {feat && fp && (
          <div className="float-wrap">
          <motion.div className="float-card glass" animate={reduced() ? undefined : { y: [0, -10, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
            <Link to={`/l/${feat.id}`} style={{ display: 'flex', gap: 12, alignItems: 'center', flex: 1, minWidth: 0 }}>
              <img src={feat.photos[0]} alt="" referrerPolicy="no-referrer" />
              <div style={{ minWidth: 0 }}>
                <div className="p tnum">{fp.main}<small> {fp.per}</small></div>
                <div className="d">{feat.district || cityLabel(feat.city)}</div>
              </div>
            </Link>
            <span className="heart-wrap"><HeartBtn id={feat.id} /></span>
          </motion.div>
          </div>
        )}
        <div className="wrap hero-inner">
          <div className="hero-content">
            <div className="hero-tabs glass hero-anim">
              {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
                <button key={d} className={deal === d ? 'on' : ''} onClick={() => { setDeal(d); setPmax(null) }}>
                  {deal === d && <motion.span layoutId="hero-tab" className="tab-bg" transition={{ type: 'spring', stiffness: 450, damping: 36 }} />}
                  {t[`deal_${d}`]}
                </button>
              ))}
            </div>
            <h1>
              <span className="line"><span>{t.hero_1}</span></span>
              <span className="line"><span>{t.hero_2}</span></span>
              <span className="line"><span className="italic-accent">{t.hero_3}</span></span>
            </h1>
            <p className="hero-sub hero-anim">{t.hero_sub}</p>
            <form className="searchbar glass hero-anim" onSubmit={(e) => { e.preventDefault(); go() }}>
              <IconSearch size={20} style={{ opacity: 0.7, flex: 'none' }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.where} aria-label={t.where} enterKeyHint="search" />
              <Magnetic><button className="round-arrow" type="submit" aria-label={t.search}><IconArrowRight size={20} /></button></Magnetic>
            </form>
            <div className="hero-chips hero-anim">
              <DropChip label={cityLabel(city)} icon={<IconMapPin size={16} />}>
                {(close) => (['beograd', 'novi-sad'] as City[]).map((c) => (
                  <button key={c} className={city === c ? 'on' : ''} onClick={() => { setCity(c); close() }}>{cityLabel(c)}</button>
                ))}
              </DropChip>
              <DropChip label={rooms.length ? rooms.map((r) => roomsShort(r, t)).join(', ') : t.rooms_any} active={rooms.length > 0}>
                {() => ROOM_OPTS.map((r) => (
                  <button key={r} className={rooms.includes(r) ? 'on' : ''} onClick={() => setRooms((x) => x.includes(r) ? x.filter((y) => y !== r) : [...x, r].sort())}>
                    {roomsShort(r, t)}{rooms.includes(r) && ' ✓'}
                  </button>
                ))}
              </DropChip>
              <DropChip label={pmax ? fmt(t.price_to, num(pmax)) : t.price_any} active={!!pmax}>
                {(close) => (
                  <>
                    {PRICE_STEPS[deal].map((p) => (
                      <button key={p} className={pmax === p ? 'on' : ''} onClick={() => { setPmax(p); close() }}>{fmt(t.price_to, num(p))}</button>
                    ))}
                    {pmax && <button onClick={() => { setPmax(null); close() }} className="dim">{t.reset}</button>}
                  </>
                )}
              </DropChip>
              <button className="chip" onClick={() => go({}, 'filters')}><IconAdjustmentsHorizontal size={17} />{t.filters}</button>
            </div>
            <div className="hero-features hero-anim">
              <div><IconBolt size={24} stroke={1.5} /><div><b>{t.f_fast}</b><span>{t.f_fast_sub}</span></div></div>
              <div><IconShieldCheck size={24} stroke={1.5} /><div><b>{t.f_clean}</b><span>{t.f_clean_sub}</span></div></div>
              <div><IconBell size={24} stroke={1.5} /><div><b>{t.f_notify}</b><span>{t.f_notify_sub}</span></div></div>
            </div>
          </div>
          {feat && fp && (
            <Link to={`/l/${feat.id}`} className="float-card glass desk-hide hero-anim">
              <img src={feat.photos[0]} alt="" referrerPolicy="no-referrer" />
              <div style={{ minWidth: 0 }}>
                <div className="p tnum">{fp.main}<small> {fp.per}</small></div>
                <div className="d">{feat.district || cityLabel(feat.city)}</div>
              </div>
              <span className="heart-wrap"><HeartBtn id={feat.id} /></span>
            </Link>
          )}
        </div>
        <div className="scroll-hint" aria-hidden />
      </section>

      {/* ------------------------------------------------ DISTRICTS */}
      <section className="section districts-section">
        <div className="wrap section-head">
          <div>
            <SplitWords text={`${t.popular} ${t.popular_city[city]}`} />
          </div>
          <Link to="/districts" className="icon-btn" aria-label={t.see_all}><IconArrowRight size={19} /></Link>
        </div>
        <div className="districts-pin">
          <div className="districts-track">
            {(districts.length ? districts : Array.from({ length: 5 }, () => null)).map((d, i) => (
              d ? (
                <Link key={d.name} className="dcard" to={`/search?${filtersToQuery({ ...emptyFilters(deal, city), districts: [d.name] })}`}>
                  <div className="dcard-inner"><img src={dImgs[i]} alt="" loading="lazy" /></div>
                  <div className="dcard-meta">
                    <div>
                      <h3>{d.name}</h3>
                      <p className="tnum">{d.count} {plural(lang, d.count, t.pl.ads)}{d.median_m2 ? ` · ${num(d.median_m2)} ${t.per_m2}` : d.median_price ? ` · € ${num(d.median_price)}` : ''}</p>
                    </div>
                    <span className="round-arrow"><IconArrowUpRight size={18} /></span>
                  </div>
                </Link>
              ) : <div key={i} className="dcard skeleton" />
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ STATS + MARQUEE */}
      <section className="section">
        <div className="wrap">
          <div className="stats" data-reveal>
            <div className="stat"><Counter value={data?.total || 0} className="tnum" /><span>{plural(lang, data?.total || 0, t.pl.live)}</span></div>
            <div className="stat"><Counter value={data?.today || 0} className="tnum" /><span>{plural(lang, data?.today || 0, t.pl.today)}</span></div>
            <div className="stat"><Counter value={data?.sources || 0} className="tnum" /><span>{plural(lang, data?.sources || 0, t.pl.src)}</span></div>
          </div>
        </div>
        <div className="marquee" aria-hidden>
          <div className="marquee-track">
            {[0, 1].map((k) => (
              <span key={k}>4zida <i /> CityExpert <i /> Telegram <i /> {t.city_beograd} <i /> {t.city_novi_sad} <i /> {t.deal_rent} <i /> {t.deal_daily} <i /> {t.deal_sale} <i /></span>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ FRESH */}
      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <div><SplitWords text={t.fresh} /><p>{t.fresh_sub}</p></div>
            <button className="btn btn-ghost btn-sm" onClick={() => go()}><span className="txt">{t.see_all}</span><IconArrowRight size={16} /></button>
          </div>
          <div className="grid">
            {data ? data.fresh.slice(0, 8).map((c) => <div key={c.id} data-reveal><ListingCard c={c} /></div>)
              : Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} />)}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ BELOW MARKET */}
      {data && data.deals.length > 0 && (
        <section className="section">
          <div className="wrap">
            <div className="section-head">
              <div><SplitWords text={t.below} /><p>{t.below_sub}</p></div>
              <button className="btn btn-ghost btn-sm" onClick={() => go({ below_market: true })}><span className="txt">{t.see_all}</span><IconArrowRight size={16} /></button>
            </div>
            <div className="rail" data-lenis-prevent-wheel>
              {data.deals.map((c) => <div key={c.id} data-reveal><ListingCard c={c} /></div>)}
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------ HOW IT WORKS */}
      <section className="section">
        <div className="wrap">
          <div className="section-head"><SplitWords text={t.how_title} /></div>
          <div className="stack">
            {[[t.how_1, t.how_1s], [t.how_2, t.how_2s], [t.how_3, t.how_3s]].map(([h, p], i) => (
              <div className="stack-card" key={i}>
                <span className="n">0{i + 1}</span>
                <div><h3>{h}</h3><p>{p}</p></div>
                <span className="glow" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ CTA */}
      <section className="section">
        <div className="wrap">
          <div className="cta" data-reveal>
            <SplitWords text={t.cta_title} />
            <p>{t.cta_sub}</p>
            <Magnetic strength={0.25}>
              <button className="btn btn-primary" style={{ height: 56, padding: '0 28px' }} onClick={() => go({}, 'save')}>
                <IconBrandTelegram size={20} />{t.cta_btn}
              </button>
            </Magnetic>
          </div>
        </div>
      </section>
      <Footer />
    </div>
  )
}

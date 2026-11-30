import { memo, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { IconChevronUp, IconHeart, IconHeartFilled, IconMapPin, IconShare3, IconMap2, IconRosette } from '@tabler/icons-react'
import { useT2 } from '../i18n2'
import type { Card } from '../api'
import { useStore } from '../store'
import { ago, floorLabel, placeLine, priceParts, roomsLabel, titleOf } from '../format'
import { fmt } from '../i18n'
import { shareListing } from './ListingBody'

interface Props {
  c: Card
  /** full-size photos from the listing details, once loaded */
  full?: string[]
  active: boolean
  isNew?: boolean
  onDetails: () => void
  onMap?: () => void
}

/** One full-screen apartment: photos swipe sideways, tap sides to step, double tap to like. */
function ReelBase({ c, full, active, isNew, onDetails, onMap }: Props) {
  const { t, favs, toggleFav, toast } = useStore()
  const t2 = useT2()
  const [slide, setSlide] = useState(0)
  const [burst, setBurst] = useState(0)
  const strip = useRef<HTMLDivElement>(null)
  const lastTap = useRef(0)
  const tapTimer = useRef(0)
  const fav = favs.has(c.id)
  const photos = (full && full.length ? full : c.photos).slice(0, 10)
  const { main, per } = priceParts(c.price, c.deal, t)
  const below = c.market_delta != null && c.market_delta <= -7

  // reset to first photo when the reel leaves the screen
  useEffect(() => {
    if (!active && slide && strip.current) { strip.current.scrollTo({ left: 0 }); setSlide(0) }
  }, [active, slide])

  const go = (i: number) => {
    const el = strip.current
    if (!el) return
    const n = Math.max(0, Math.min(photos.length - 1, i))
    el.scrollTo({ left: n * el.clientWidth, behavior: 'smooth' })
  }

  const onTap = (e: React.MouseEvent) => {
    const now = Date.now()
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left
    const w = e.currentTarget.clientWidth
    if (now - lastTap.current < 280) {
      clearTimeout(tapTimer.current)
      if (!fav) toggleFav(c.id)
      setBurst((b) => b + 1)
      lastTap.current = 0
      return
    }
    lastTap.current = now
    tapTimer.current = window.setTimeout(() => {
      if (x < w * 0.3) go(slide - 1)
      else if (x > w * 0.7) go(slide + 1)
    }, 280)
  }

  return (
    <section className={`reel ${active ? 'on' : ''} ${c.direct ? 'direct' : ''}`} data-id={c.id}>
      <div className="reel-photos" ref={strip} key={photos[0]} onClick={onTap}
        onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((p, i) => (
          <div key={i} className="reel-slide"><img src={p} alt="" referrerPolicy="no-referrer" draggable={false}
            loading={i === 0 || (active && i < 3) ? 'eager' : 'lazy'} decoding="async" /></div>
        ))}
      </div>
      {photos.length > 1 && <div className="reel-bars">{photos.map((_, i) => <i key={i} className={i <= slide ? 'on' : ''} />)}</div>}

      <AnimatePresence>
        {burst > 0 && (
          <motion.span key={burst} className="reel-burst" initial={{ scale: 0.3, opacity: 0, rotate: -12 }}
            animate={{ scale: [0.3, 1.25, 1], opacity: [0, 1, 1], rotate: [-12, 6, 0] }} exit={{ opacity: 0, scale: 1.5, y: -40 }}
            transition={{ duration: 0.45 }} onAnimationComplete={() => setTimeout(() => setBurst(0), 250)}>
            <IconHeartFilled size={120} />
          </motion.span>
        )}
      </AnimatePresence>

      <div className="reel-side">
        <button onClick={() => toggleFav(c.id)} className={fav ? 'on' : ''} aria-label={t.favorites}>
          <motion.span key={String(fav)} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 15 }}>
            {fav ? <IconHeartFilled size={32} /> : <IconHeart size={32} stroke={1.8} />}
          </motion.span>
          <span>{t.r_save}</span>
        </button>
        {onMap && c.lat && (
          <button onClick={onMap} aria-label={t.map}><IconMap2 size={30} stroke={1.8} /><span>{t.map}</span></button>
        )}
        <button onClick={() => shareListing(c.id, titleOf(c, t), toast, t.copied)} aria-label={t.share}><IconShare3 size={30} stroke={1.8} /><span>{t.share}</span></button>
      </div>

      <button className="reel-info" onClick={onDetails}>
        {c.direct && c.owner && (
          <div className="reel-author">
            <span className="avatar">{c.owner.avatar ? <img src={c.owner.avatar} alt="" /> : (c.owner.agency || c.owner.name || '?').slice(0, 1).toUpperCase()}</span>
            <span className="ra-txt">
              <b>{c.owner.agency || c.owner.name}{c.owner.partner && <IconRosette size={15} className="ra-pr" />}</b>
              <small>{c.owner.role === 'agent' ? t2.direct_agent : t2.direct_owner} · Kvadrat</small>
            </span>
          </div>
        )}
        <div className="reel-tags">
          {c.direct && <span className="direct">{t2.direct_badge}</span>}
          {isNew && <span className="new">{t.r_new}</span>}
          {below && <span className="good">{fmt(t.below_pct, Math.abs(Math.round(c.market_delta!)))}</span>}
          {!below && c.price_drop ? <span className="good">{fmt(t.price_drop, c.price_drop)}</span> : null}
          {c.advertiser === 'owner' && !c.direct && <span>{t.owner}</span>}
          <span>{ago(c.posted_at, t)}</span>
        </div>
        <div className="reel-price tnum">{main}<small>{per}</small></div>
        <div className="reel-place"><IconMapPin size={17} stroke={2} />{placeLine(c) || (c.city === 'beograd' ? t.city_beograd : t.city_novi_sad)}</div>
        <div className="reel-meta">{[roomsLabel(c.rooms, t), c.m2 ? `${c.m2} ${t.m2}` : null, floorLabel(c, t), c.price_m2 ? `${Math.round(c.price_m2)} ${t.per_m2}` : null].filter(Boolean).join('  ·  ')}</div>
        <span className="reel-more"><IconChevronUp size={16} stroke={2.4} />{t.r_details}</span>
      </button>
    </section>
  )
}

export const Reel = memo(ReelBase)

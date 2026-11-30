import { memo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowUpRight, IconHeart, IconHeartFilled, IconTrendingDown, IconRosette } from '@tabler/icons-react'
import { useT2 } from '../i18n2'
import type { Card } from '../api'
import { useStore } from '../store'
import { ago, floorLabel, placeLine, priceParts, roomsLabel, titleOf } from '../format'
import { fmt } from '../i18n'

export const HeartBtn = ({ id, size = 18 }: { id: number; size?: number }) => {
  const { favs, toggleFav, t } = useStore()
  const on = favs.has(id)
  return (
    <button className={`heart ${on ? 'on' : ''}`} aria-label={t.favorites} aria-pressed={on}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleFav(id) }}>
      {on ? <IconHeartFilled size={size} /> : <IconHeart size={size} stroke={1.8} />}
    </button>
  )
}

function ListingCardBase({ c, compact }: { c: Card; compact?: boolean }) {
  const { t } = useStore()
  const t2 = useT2()
  const [slide, setSlide] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const photos = c.photos.length ? c.photos.slice(0, 6) : ['']
  const { main, per } = priceParts(c.price, c.deal, t)
  const below = c.market_delta != null && c.market_delta <= -7
  const meta = [roomsLabel(c.rooms, t), c.m2 ? `${c.m2} ${t.m2}` : null, compact ? null : floorLabel(c, t)].filter(Boolean)

  return (
    <Link to={`/l/${c.id}`} className={`lcard ${c.active === false ? 'gone' : ''} ${c.direct ? 'direct' : ''}`}>
      <div className="lcard-media"
        onPointerMove={(e) => {
          // desktop only: scrub through photos by moving the cursor across the image (Avito-style).
          // iOS fires synthetic mouse events on tap, so touch/pen pointers are ignored.
          if (e.pointerType !== 'mouse' || photos.length < 2 || !ref.current) return
          const r = e.currentTarget.getBoundingClientRect()
          const i = Math.min(photos.length - 1, Math.floor(((e.clientX - r.left) / r.width) * photos.length))
          if (i !== slide) { ref.current.scrollTo({ left: i * ref.current.clientWidth }); setSlide(i) }
        }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse' && ref.current && slide) { ref.current.scrollTo({ left: 0 }); setSlide(0) } }}>
        <div className="lcard-slides" ref={ref}
          onScroll={(e) => { const el = e.currentTarget; setSlide(Math.round(el.scrollLeft / el.clientWidth)) }}>
          {photos.map((p, i) => (
            p ? <img key={i} src={p} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />
              : <div key={i} className="skeleton" style={{ flex: 'none', width: '100%', height: '100%', borderRadius: 0 }} />
          ))}
        </div>
        <div className="lcard-top">
          {below && <span className="badge badge-good"><IconTrendingDown size={14} />{fmt(t.below_pct, Math.abs(Math.round(c.market_delta!)))}</span>}
          {!below && c.price_drop ? <span className="badge badge-good">{fmt(t.price_drop, c.price_drop)}</span> : null}
          {c.direct && <span className="badge badge-direct"><IconRosette size={14} />{t2.direct_badge}{c.owner?.role === 'agent' ? ` · ${t2.direct_agent}` : ` · ${t2.direct_owner}`}</span>}
          {c.advertiser === 'owner' && !c.direct && <span className="badge badge-glass">{t.owner}</span>}
          <HeartBtn id={c.id} />
        </div>
        {photos.length > 1 && (
          <div className="dots">{photos.map((_, i) => <i key={i} className={i === slide ? 'on' : ''} />)}</div>
        )}
        <div className="lcard-price">
          <div><b className="tnum">{main}</b>{per && <small> {per}</small>}</div>
          {compact && <div className="sub">{[c.district, c.m2 ? `${c.m2} ${t.m2}` : null].filter(Boolean).join(' · ') || '\u00a0'}</div>}
        </div>
        <span className="lcard-go"><IconArrowUpRight size={18} /></span>
      </div>
      {!compact && (
        <div className="lcard-body">
          <div className="lcard-title">{placeLine(c) || titleOf(c, t)}</div>
          <div className="lcard-meta one">
            {meta.map((m, i) => <span key={i} style={{ display: 'contents' }}>{i > 0 && <i className="sep" />}<span>{m}</span></span>)}
          </div>
          <div className="lcard-meta one" style={{ marginTop: 3 }}>
            {c.price_m2 ? <><span className="tnum">{Math.round(c.price_m2)} {t.per_m2}</span><i className="sep" /></> : null}
            <span className="dim">{ago(c.posted_at, t)}</span>
          </div>
        </div>
      )}
    </Link>
  )
}

export const ListingCard = memo(ListingCardBase)

export function CardSkeleton() {
  return (
    <div>
      <div className="skeleton" style={{ aspectRatio: '4/3' }} />
      <div className="skeleton" style={{ height: 14, width: '70%', marginTop: 14, borderRadius: 6 }} />
      <div className="skeleton" style={{ height: 12, width: '45%', marginTop: 8, borderRadius: 6 }} />
    </div>
  )
}

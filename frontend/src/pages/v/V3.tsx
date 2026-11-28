import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconAdjustmentsHorizontal, IconArrowUpRight, IconHeart, IconHeartFilled, IconMapPin, IconShare3 } from '@tabler/icons-react'
import type { Card, Deal } from '../../api'
import { useStore } from '../../store'
import { agoRu, eur, per, placeOf, roomsRu, useVariantData, VariantBar } from './shared'
import './variants.css'

function Reel({ c }: { c: Card }) {
  const { favs, toggleFav } = useStore()
  const [slide, setSlide] = useState(0)
  const [burst, setBurst] = useState(0)
  const last = useRef(0)
  const fav = favs.has(c.id)
  const photos = c.photos.slice(0, 8)
  const below = c.market_delta != null && c.market_delta <= -7
  const onTap = () => {
    const now = Date.now()
    if (now - last.current < 300) { if (!fav) toggleFav(c.id); setBurst((b) => b + 1) }
    last.current = now
  }
  return (
    <section className="v3-reel">
      <div className="v3-photos" onClick={onTap} onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((p, i) => <img key={i} src={p} alt="" referrerPolicy="no-referrer" loading={i ? 'lazy' : 'eager'} draggable={false} />)}
      </div>
      <div className="v3-bars">{photos.map((_, i) => <i key={i} className={i <= slide ? 'on' : ''} />)}</div>
      <AnimatePresence>
        {burst > 0 && (
          <motion.span key={burst} className="v3-burst" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: [0.3, 1.25, 1], opacity: [0, 1, 1] }} exit={{ opacity: 0, scale: 1.4 }}
            transition={{ duration: 0.5 }} onAnimationComplete={() => setTimeout(() => setBurst(0), 300)}>
            <IconHeartFilled size={110} />
          </motion.span>
        )}
      </AnimatePresence>
      <div className="v3-side">
        <button onClick={() => toggleFav(c.id)} className={fav ? 'on' : ''}>{fav ? <IconHeartFilled size={30} /> : <IconHeart size={30} />}<span>{fav ? 'Сохр.' : 'Нрав.'}</span></button>
        <button onClick={() => navigator.share?.({ url: `${location.origin}/l/${c.id}` }).catch(() => {})}><IconShare3 size={28} /><span>Поделиться</span></button>
        <Link to={`/l/${c.id}`}><IconArrowUpRight size={28} /><span>Открыть</span></Link>
      </div>
      <div className="v3-info">
        <div className="v3-tags">
          {below && <span className="good">−{Math.abs(Math.round(c.market_delta!))}% к рынку</span>}
          {c.advertiser === 'owner' && <span>Собственник</span>}
          <span>{agoRu(c.posted_at)} назад</span>
        </div>
        <div className="v3-price">{eur(c.price)}<small>{per(c.deal)}</small></div>
        <div className="v3-place"><IconMapPin size={16} />{placeOf(c) || 'Белград'}</div>
        <div className="v3-meta">{[roomsRu(c.rooms), c.m2 ? `${c.m2} м²` : null, c.floor != null ? `${c.floor} этаж` : null, c.price_m2 ? `${Math.round(c.price_m2)} €/м²` : null].filter(Boolean).join('  ·  ')}</div>
      </div>
    </section>
  )
}

export default function V3() {
  const [deal, setDeal] = useState<Deal>('rent')
  const { items } = useVariantData(deal)
  return (
    <div className="v3">
      <div className="v3-top">
        <span className="v3-logo">kvadrat</span>
        <div className="v3-tabs">
          {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
            <button key={d} className={deal === d ? 'on' : ''} onClick={() => setDeal(d)}>{d === 'rent' ? 'Аренда' : d === 'daily' ? 'Посуточно' : 'Покупка'}</button>
          ))}
        </div>
        <span className="v3-filter"><IconAdjustmentsHorizontal size={22} /></span>
      </div>
      <div className="v3-feed" data-lenis-prevent>
        {items.map((c) => <Reel key={c.id} c={c} />)}
      </div>
      <VariantBar n={3} />
    </div>
  )
}

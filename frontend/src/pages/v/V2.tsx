import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { animate, motion, useDragControls, useMotionValue } from 'motion/react'
import { IconAdjustmentsHorizontal, IconSearch, IconUser, IconX } from '@tabler/icons-react'
import { emptyFilters, type Card, type Deal } from '../../api'
import { MapView } from '../../components/MapView'
import { HeartBtn } from '../../components/ListingCard'
import { agoRu, eur, per, placeOf, roomsRu, useVariantData, VariantBar } from './shared'
import './variants.css'

export default function V2() {
  const [deal, setDeal] = useState<Deal>('rent')
  const { home, items } = useVariantData(deal)
  const f = useMemo(() => emptyFilters(deal, 'beograd'), [deal])
  const [sel, setSel] = useState<Card | null>(null)
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const snaps = [vh - 150, vh * 0.5, 90] // peek, half, full (top offset)
  const desk = typeof window !== 'undefined' && window.innerWidth > 860
  const y = useMotionValue(desk ? snaps[2] : snaps[1])
  const [full, setFull] = useState(desk)
  const listRef = useRef<HTMLDivElement>(null)
  const drag = useDragControls()

  const snapTo = (v: number) => {
    animate(y, v, { type: 'spring', stiffness: 400, damping: 40 })
    setFull(v === snaps[2])
  }

  return (
    <div className="v2">
      <div className="v2-map">
        <MapView f={f} theme="light" accent="#111111" controls={false} onSelect={(c) => { setSel(c); if (c) snapTo(snaps[0]) }} />
      </div>

      <div className="v2-top">
        <div className="v2-island">
          <IconSearch size={19} />
          <span className="grow">Белград, любой район</span>
          <span className="v2-ico"><IconAdjustmentsHorizontal size={18} /></span>
          <span className="v2-ico dark"><IconUser size={18} /></span>
        </div>
        <div className="v2-chips">
          {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
            <button key={d} className={deal === d ? 'on' : ''} onClick={() => setDeal(d)}>
              {d === 'rent' ? 'Аренда' : d === 'daily' ? 'Посуточно' : 'Покупка'}
            </button>
          ))}
          <button>Комнаты</button><button>Цена</button><button>Ниже рынка</button>
        </div>
      </div>

      {sel && (
        <motion.div className="v2-sel" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
          <Link to={`/l/${sel.id}`} className="v2-sel-card">
            <img src={sel.photos[0]} alt="" referrerPolicy="no-referrer" />
            <div>
              <b>{eur(sel.price)} <small>{per(sel.deal)}</small></b>
              <span>{placeOf(sel)}</span>
              <span className="dim">{[roomsRu(sel.rooms), sel.m2 ? `${sel.m2} м²` : null].filter(Boolean).join(' · ')}</span>
            </div>
          </Link>
          <button className="v2-x" onClick={() => setSel(null)}><IconX size={16} /></button>
        </motion.div>
      )}

      <motion.div className="v2-sheet" style={{ y }}
        drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: snaps[2], bottom: snaps[0] }} dragElastic={0.08} dragMomentum={false}
        onDragEnd={(_, info) => {
          const cur = y.get() + info.velocity.y * 0.15
          const nearest = snaps.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a))
          snapTo(nearest)
        }}>
        <div className="v2-handle" onPointerDown={(e) => drag.start(e)} onClick={() => snapTo(full ? snaps[1] : snaps[2])}>
        <div className="v2-grip" />
        <div className="v2-sheet-h">
          <b>{home ? `${home.total.toLocaleString('de-DE')} квартир` : 'Загрузка…'}</b>
          <span>{home ? `+${home.today} за сутки` : ''}</span>
        </div>
        </div>
        <div className="v2-list" ref={listRef} style={{ overflowY: full ? 'auto' : 'hidden' }} data-lenis-prevent>
          {items.map((c) => (
            <Link key={c.id} to={`/l/${c.id}`} className="v2-item">
              <div className="v2-photos">
                {c.photos.slice(0, 4).map((p, i) => <img key={i} src={p} alt="" referrerPolicy="no-referrer" loading="lazy" />)}
                <span className="v2-heart"><HeartBtn id={c.id} /></span>
              </div>
              <div className="v2-info">
                <b>{eur(c.price)} <small>{per(c.deal)}</small></b>
                {c.market_delta != null && c.market_delta <= -7 && <em>−{Math.abs(Math.round(c.market_delta))}% к рынку</em>}
              </div>
              <div className="v2-sub">{[roomsRu(c.rooms), c.m2 ? `${c.m2} м²` : null, placeOf(c)].filter(Boolean).join(' · ')}</div>
              <div className="v2-sub dim">{agoRu(c.posted_at)} назад · {c.source === 'tg' ? 'Telegram' : c.source}</div>
            </Link>
          ))}
        </div>
      </motion.div>
      <VariantBar n={2} />
    </div>
  )
}

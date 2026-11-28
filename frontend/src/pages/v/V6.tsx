import { useState } from 'react'
import { Link } from 'react-router-dom'
import '@fontsource-variable/unbounded'
import { IconArrowUpRight, IconSearch } from '@tabler/icons-react'
import type { Deal } from '../../api'
import { HeartBtn } from '../../components/ListingCard'
import { agoRu, eur, per, placeOf, roomsRu, useVariantData, VariantBar } from './shared'
import './variants.css'

const ROT = [-3, 2, -1.5, 2.5, -2, 1.5]

export default function V6() {
  const [deal, setDeal] = useState<Deal>('rent')
  const { home, items } = useVariantData(deal)
  return (
    <div className="v6">
      <header className="v6-head">
        <span className="v6-logo">KVADRAT<sup>®</sup></span>
        <span className="v6-live">● {home ? home.total.toLocaleString('de-DE') : '…'} LIVE</span>
      </header>
      <section className="v6-hero">
        <h1>Хата<br /><span>в Белграде</span><br />за 5 минут</h1>
        <div className="v6-search"><IconSearch size={22} stroke={2.6} /><span>Где ищем?</span><b>ГО →</b></div>
        <div className="v6-tabs">
          {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
            <button key={d} className={deal === d ? 'on' : ''} onClick={() => setDeal(d)}>{d === 'rent' ? 'СНЯТЬ' : d === 'daily' ? 'НА СУТКИ' : 'КУПИТЬ'}</button>
          ))}
        </div>
        <span className="v6-sticker s1">+{home?.today ?? '…'} за сутки</span>
        <span className="v6-sticker s2">БЕЗ ДУБЛЕЙ</span>
      </section>
      <div className="v6-marquee"><div>{Array.from({ length: 2 }, (_, k) => <span key={k}>4ZIDA ✦ CITYEXPERT ✦ TELEGRAM ✦ ВРАЧАР ✦ ДОРЧОЛ ✦ НОВИ БЕОГРАД ✦ ЗЕМУН ✦ </span>)}</div></div>
      <div className="v6-grid">
        {items.map((c, i) => {
          const below = c.market_delta != null && c.market_delta <= -7
          return (
            <Link key={c.id} to={`/l/${c.id}`} className="v6-card" style={{ ['--r' as string]: `${ROT[i % ROT.length]}deg` }}>
              <div className="v6-img">
                <img src={c.photos[0]} alt="" referrerPolicy="no-referrer" loading="lazy" />
                {below && <span className="v6-badge">−{Math.abs(Math.round(c.market_delta!))}% к рынку</span>}
                <span className="v6-heart"><HeartBtn id={c.id} /></span>
              </div>
              <div className="v6-body">
                <b className="v6-price">{eur(c.price)}<small>{per(c.deal)}</small></b>
                <span>{[roomsRu(c.rooms), c.m2 ? `${c.m2} м²` : null].filter(Boolean).join(' / ')}</span>
                <span className="v6-place">{placeOf(c) || 'Белград'} · {agoRu(c.posted_at)}</span>
              </div>
              <span className="v6-go"><IconArrowUpRight size={20} stroke={2.6} /></span>
            </Link>
          )
        })}
      </div>
      <VariantBar n={6} />
    </div>
  )
}

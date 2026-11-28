import { useState } from 'react'
import { Link } from 'react-router-dom'
import { IconBuildingSkyscraper, IconCalendarEvent, IconHeart, IconHome, IconKey, IconSearch, IconUser, IconAdjustmentsHorizontal } from '@tabler/icons-react'
import type { Deal } from '../../api'
import { districtImages } from '../../images'
import { HeartBtn } from '../../components/ListingCard'
import { agoRu, eur, per, placeOf, roomsRu, useVariantData, VariantBar } from './shared'
import './variants.css'

const TABS: { d: Deal; label: string; icon: typeof IconKey }[] = [
  { d: 'rent', label: 'Аренда', icon: IconKey },
  { d: 'daily', label: 'Посуточно', icon: IconCalendarEvent },
  { d: 'sale', label: 'Покупка', icon: IconBuildingSkyscraper },
]

export default function V1() {
  const [deal, setDeal] = useState<Deal>('rent')
  const { home, items } = useVariantData(deal)
  const ds = (home?.districts || []).slice(0, 9)
  const imgs = districtImages('beograd', ds.map((d) => d.name))
  return (
    <div className="v1">
      <header className="v1-head">
        <span className="v1-logo"><i />kvadrat</span>
        <button className="v1-search">
          <IconSearch size={18} stroke={2.4} />
          <span><b>Где хотите жить?</b><small>Белград · любой район · любая цена</small></span>
          <span className="v1-filter"><IconAdjustmentsHorizontal size={18} /></span>
        </button>
        <span className="v1-avatar"><IconUser size={18} /></span>
      </header>

      <nav className="v1-tabs">
        {TABS.map((t) => (
          <button key={t.d} className={deal === t.d ? 'on' : ''} onClick={() => setDeal(t.d)}>
            <t.icon size={24} stroke={1.6} /><span>{t.label}</span>
          </button>
        ))}
      </nav>

      <section className="v1-stories">
        {ds.map((d, i) => (
          <Link key={d.name} to="/search" className="v1-story">
            <span className="ring"><img src={imgs[i]} alt="" /></span>
            <b>{d.name}</b>
            <small>{d.count}</small>
          </Link>
        ))}
      </section>

      <div className="v1-section-h">
        <h2>Свежие квартиры в Белграде</h2>
        <span>{home ? `${home.total.toLocaleString('de-DE')} вариантов` : ''}</span>
      </div>

      <div className="v1-grid">
        {items.map((c) => (
          <Link key={c.id} to={`/l/${c.id}`} className="v1-card">
            <div className="v1-img">
              <img src={c.photos[0]} alt="" referrerPolicy="no-referrer" loading="lazy" />
              {c.market_delta != null && c.market_delta <= -7 && <span className="v1-pill">Ниже рынка на {Math.abs(Math.round(c.market_delta))}%</span>}
              {c.advertiser === 'owner' && !(c.market_delta != null && c.market_delta <= -7) && <span className="v1-pill">Собственник</span>}
              <span className="v1-heart"><HeartBtn id={c.id} /></span>
            </div>
            <div className="v1-row"><b>{placeOf(c) || 'Белград'}</b><span>{agoRu(c.posted_at)}</span></div>
            <div className="v1-meta">{[roomsRu(c.rooms), c.m2 ? `${c.m2} м²` : null, c.floor != null ? `${c.floor} эт.` : null].filter(Boolean).join(' · ')}</div>
            <div className="v1-price"><b>{eur(c.price)}</b> {per(c.deal)}</div>
          </Link>
        ))}
      </div>

      <nav className="v1-bnav">
        <span className="on"><IconHome size={24} />Поиск</span>
        <span><IconHeart size={24} />Избранное</span>
        <span><IconUser size={24} />Профиль</span>
      </nav>
      <VariantBar n={1} />
    </div>
  )
}

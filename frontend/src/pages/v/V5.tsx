import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowUpRight, IconBolt, IconSearch, IconTrendingDown } from '@tabler/icons-react'
import { emptyFilters, type Deal } from '../../api'
import { MapView } from '../../components/MapView'
import { agoRu, eur, per, placeOf, roomsRu, useVariantData, VariantBar } from './shared'
import './variants.css'

export default function V5() {
  const [deal, setDeal] = useState<Deal>('rent')
  const { home, items } = useVariantData(deal)
  const f = useMemo(() => emptyFilters(deal, 'beograd'), [deal])
  const ds = (home?.districts || []).filter((d) => (deal === 'daily' ? d.median_price : d.median_m2)).slice(0, 8)
  const max = Math.max(1, ...ds.map((d) => (deal === 'daily' ? d.median_price : d.median_m2 || 0)))
  const lastHour = items.filter((c) => c.posted_at && Date.now() - new Date(c.posted_at).getTime() < 3600e3).length
  const deals = items.filter((c) => c.market_delta != null && c.market_delta <= -7).slice(0, 4)
  return (
    <div className="v5">
      <header className="v5-head">
        <span className="v5-logo">▚ kvadrat</span>
        <div className="v5-seg">
          {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
            <button key={d} className={deal === d ? 'on' : ''} onClick={() => setDeal(d)}>{d === 'rent' ? 'Аренда' : d === 'daily' ? 'Сутки' : 'Покупка'}</button>
          ))}
        </div>
      </header>
      <div className="v5-grid">
        <div className="v5-tile v5-hero">
          <span className="v5-label">Белград · прямо сейчас</span>
          <b className="v5-big">{home ? home.total.toLocaleString('de-DE') : '—'}</b>
          <span className="v5-sub">квартир из сайтов и Telegram, без дублей</span>
          <div className="v5-search"><IconSearch size={18} /><span>Район, улица, «с животными»…</span><span className="v5-go"><IconArrowUpRight size={18} /></span></div>
        </div>
        <div className="v5-tile v5-stat">
          <span className="v5-label">За сутки</span>
          <b className="v5-mid">+{home?.today ?? '—'}</b>
          <span className="v5-sub">новых объявлений</span>
        </div>
        <div className="v5-tile v5-stat accent">
          <IconBolt size={20} />
          <b className="v5-mid">{lastHour}</b>
          <span className="v5-sub">за последний час</span>
        </div>
        <div className="v5-tile v5-chart">
          <span className="v5-label">{deal === 'daily' ? 'Медиана за ночь' : 'Медиана €/м²'} по районам</span>
          <div className="v5-bars">
            {ds.map((d) => {
              const v = deal === 'daily' ? d.median_price : d.median_m2 || 0
              return (
                <div key={d.name} className="v5-bar">
                  <span>{d.name}</span>
                  <i><em style={{ width: `${(v / max) * 100}%` }} /></i>
                  <b>{Math.round(v)}</b>
                </div>
              )
            })}
          </div>
        </div>
        <div className="v5-tile v5-map">
          <MapView f={f} theme="light" accent="#2f5bff" controls={false} />
        </div>
        <div className="v5-tile v5-deals">
          <span className="v5-label"><IconTrendingDown size={16} /> Ниже рынка</span>
          {deals.map((c) => (
            <Link key={c.id} to={`/l/${c.id}`} className="v5-row">
              <img src={c.photos[0]} alt="" referrerPolicy="no-referrer" />
              <div><b>{eur(c.price)}</b><span>{placeOf(c)}</span></div>
              <em>−{Math.abs(Math.round(c.market_delta!))}%</em>
            </Link>
          ))}
        </div>
        <div className="v5-tile v5-fresh">
          <span className="v5-label">Свежее</span>
          <div className="v5-fresh-grid">
            {items.slice(0, 8).map((c) => (
              <Link key={c.id} to={`/l/${c.id}`} className="v5-card">
                <img src={c.photos[0]} alt="" referrerPolicy="no-referrer" loading="lazy" />
                <b>{eur(c.price)} <small>{per(c.deal)}</small></b>
                <span>{[roomsRu(c.rooms), c.m2 ? `${c.m2} м²` : null].filter(Boolean).join(' · ')}</span>
                <span className="dim">{placeOf(c)} · {agoRu(c.posted_at)}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
      <VariantBar n={5} />
    </div>
  )
}

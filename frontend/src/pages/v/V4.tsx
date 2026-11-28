import { useState } from 'react'
import { Link } from 'react-router-dom'
import '@fontsource-variable/playfair-display'
import type { Deal } from '../../api'
import { districtImages } from '../../images'
import { agoRu, eur, per, placeOf, roomsRu, useVariantData, VariantBar } from './shared'
import './variants.css'

const NOTES: Record<string, string> = {
  'Vračar': 'Каштаны, Храм Святого Саввы и кафе на каждом углу. Самый «уютный» район центра.',
  'Stari grad': 'Дорчол и Калемегдан: старые фасады, брусчатка и вид на слияние рек.',
  'Novi Beograd': 'Широкие бульвары, новые дома и набережная. Много света и парковок.',
  'Zvezdara': 'Зелёные холмы и тишина в десяти минутах от центра.',
  'Savski venac': 'Сеняк, Дединье и «Белград на воде» — самый престижный адрес.',
  'Zemun': 'Город в городе: черепичные крыши, Гардош и набережная Дуная.',
  'Voždovac': 'Спокойные кварталы, парки и удобная дорога в центр.',
  'Palilula': 'Ташмайдан, Ботанический сад и студенческая жизнь.',
  'Čukarica': 'Ада Циганлия под боком: озеро, велосипеды и летние пляжи.',
}

export default function V4() {
  const [deal, setDeal] = useState<Deal>('rent')
  const { home, items } = useVariantData(deal)
  const ds = (home?.districts || []).filter((d) => NOTES[d.name]).slice(0, 3)
  const imgs = districtImages('beograd', ds.map((d) => d.name))
  const [lead, ...rest] = items
  const today = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  return (
    <div className="v4">
      <header className="v4-mast">
        <span>№ {new Date().getDate()} · {today}</span>
        <h1>Kvadrat</h1>
        <nav>
          {(['rent', 'daily', 'sale'] as Deal[]).map((d) => (
            <button key={d} className={deal === d ? 'on' : ''} onClick={() => setDeal(d)}>{d === 'rent' ? 'Аренда' : d === 'daily' ? 'Посуточно' : 'Покупка'}</button>
          ))}
        </nav>
      </header>

      {lead && (
        <Link to={`/l/${lead.id}`} className="v4-lead">
          <img src={lead.photos[0]} alt="" referrerPolicy="no-referrer" />
          <div>
            <span className="v4-kicker">Квартира дня</span>
            <h2>{roomsRu(lead.rooms)} {lead.m2 ? `на ${lead.m2} метрах` : ''} — {placeOf(lead) || 'Белград'}</h2>
            <p>{eur(lead.price)} {per(lead.deal)} · опубликовано {agoRu(lead.posted_at)} назад</p>
          </div>
        </Link>
      )}

      <div className="v4-rule"><span>Районы недели</span></div>
      <div className="v4-districts">
        {ds.map((d, i) => (
          <Link key={d.name} to="/search" className="v4-district">
            <img src={imgs[i]} alt="" />
            <h3>{d.name}</h3>
            <p>{NOTES[d.name]}</p>
            <small>{d.count} квартир · {d.median_m2 ? `${Math.round(d.median_m2)} €/м²` : ''}</small>
          </Link>
        ))}
      </div>

      <div className="v4-rule"><span>Свежий выпуск — {home?.today ?? '…'} новых за сутки</span></div>
      <div className="v4-grid">
        {rest.slice(0, 15).map((c, i) => (
          <Link key={c.id} to={`/l/${c.id}`} className={`v4-item ${i % 5 === 0 ? 'wide' : ''}`}>
            <img src={c.photos[0]} alt="" referrerPolicy="no-referrer" loading="lazy" />
            <span className="v4-num">{String(i + 1).padStart(2, '0')}</span>
            <h4>{placeOf(c) || 'Белград'}</h4>
            <p>{[roomsRu(c.rooms), c.m2 ? `${c.m2} м²` : null].filter(Boolean).join(', ')} — <b>{eur(c.price)}</b> {per(c.deal)}</p>
          </Link>
        ))}
      </div>
      <footer className="v4-foot">Kvadrat · все квартиры Белграда и Нови-Сада</footer>
      <VariantBar n={4} />
    </div>
  )
}

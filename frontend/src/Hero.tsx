import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowDown, IconArrowRight, IconMouse, IconSearch } from '@tabler/icons-react'
import { api, emptyFilters, type Card, type Detail } from './api'
import { calm, useWide } from './device'
import { X, Y } from './geo'
import { comma, district, flats, line, near, num, per, price, readLS, size, spot, tinyTitle, walk, writeLS } from './lib'
import { Photo } from './ui'

type Flat = Card & Pick<Detail, 'elevator' | 'parking' | 'terrace' | 'ac' | 'heating'>
interface Flight { flat: Flat | null; district?: string | null; n: number }
const MID: Record<string, [number, number]> = { 'Stari grad': [350, 700], Vračar: [1500, -1250], 'Savski venac': [-60, -1500], Palilula: [2100, 480], Zvezdara: [3300, -900], 'Novi Beograd': [-2900, 250], Zemun: [-3650, 3250] }
let known: Flight | null = null
const flies = () => !calm() && 'DecompressionStream' in window

const Big = ({ l }: { l: string[] }) => <div className="big">{l.map((x) => <span key={x} className="mw"><span>{x}</span></span>)}</div>
const Fact = ({ b, t }: { b: ReactNode; t: string }) => <div><b>{b}</b><span>{t}</span></div>

/** The night city, three real flats with prices and the search; then the flight. The texts never wait for the map. */
export function Hero({ cards, form, toList }: { cards?: Card[]; form: ReactNode; toList: () => void }) {
  const wide = useWide()
  const track = useRef<HTMLElement>(null)
  const [f, setF] = useState<Flight | null>(() => known || readLS<Flight | null>('kvart_fly', null))
  const [can, setCan] = useState(flies)
  useEffect(() => {
    if (known) return
    api<Flight>('/api/flight').then((r) => { known = r; writeLS('kvart_fly', r); if (scrollY < 80) setF(r) }).catch(() => {})
  }, [])
  // the header and the menu are transparent over the night map and white below it
  useLayoutEffect(() => {
    const c = document.body.classList, tag = document.querySelector('meta[name=theme-color]')
    const on = () => {
      const r = track.current!.getBoundingClientRect(), a = r.bottom > (innerWidth < 900 ? 62 : 80), was = c.contains('dk-h')
      c.toggle('dk-h', a); c.toggle('dk-t', r.bottom > innerHeight - 40)
      if (a !== was || !tag?.hasAttribute('data-h')) { tag?.setAttribute('content', a ? '#0D1418' : '#FFFFFF'); tag?.setAttribute('data-h', '') }
    }
    on(); addEventListener('scroll', on, { passive: true }); addEventListener('resize', on)
    const ro = new ResizeObserver(on); ro.observe(track.current!)      // the flight makes the section longer
    return () => { ro.disconnect(); removeEventListener('scroll', on); removeEventListener('resize', on); c.remove('dk-h', 'dk-t'); tag?.setAttribute('content', '#FFFFFF'); tag?.removeAttribute('data-h') }
  }, [])
  const flat = f?.flat, d = f?.flat ? f.flat.district : f?.district, to = flat ? { x: X(flat.lng!), y: Y(flat.lat!) } : d && MID[d] ? { x: MID[d][0], y: MID[d][1] } : null
  useEffect(() => {
    let end: (() => void) | null = null, live = true
    // the map comes after the title, the prices and the search are on the screen
    const go = () => { if (!live) return; import('./flight').then((m) => { if (live && track.current) end = m.fly(track.current, { wide, calm: !can, to, house: !!flat, rooms: flat ? 3 : 0 }) }).catch(() => live && scrollY < 80 && setCan(false)) }
    const t = 'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 900 }) : (setTimeout(go, 300) as unknown as number)
    return () => { live = false; ('cancelIdleCallback' in window ? cancelIdleCallback : clearTimeout)(t); end?.() }
  }, [wide, can, flat?.id, d]) // eslint-disable-line react-hooks/exhaustive-deps
  const street = flat?.address?.split(',')[0].replace(/\s+(br\.?\s*)?\d+\s*[a-zа-я]?$/i, '').trim(), foot = flat ? walk(flat)[0] : null
  const has = flat ? [flat.terrace && 'Балкон', flat.elevator && 'Лифт', flat.parking && 'Парковка', flat.ac && 'Кондиционер', flat.pets && 'Можно с питомцем', flat.furnished === 'yes' && 'С мебелью'].filter((x): x is string => !!x).slice(0, wide ? 3 : 2) : []
  const pins = (cards || []).filter((c) => c.geo_exact && c.lat != null && c.price != null)
  return (
    <section className={`trk ${can && to ? (flat ? 'long' : 'mid') : ''}`} ref={track} aria-label="Белград: от города до квартиры"><div className="stg">
      <div className="fill sky" aria-hidden /><div className="veil" />
      <div className="kov" aria-hidden>{pins.map((c) => <div key={c.id} className="pin" data-x={X(c.lng!)} data-y={Y(c.lat!)}><span>{price(c.price)}</span></div>)}</div>
      <div className="h0"><h1 className="big"><span className="mw"><span>Ваш дом</span></span> <span className="mw"><span>в&nbsp;Белграде</span></span></h1><p>Квартиры и&nbsp;мастера. С&nbsp;ценами, на&nbsp;карте, на&nbsp;русском.</p></div>
      {cards?.slice(0, wide ? 3 : 2).map((c, i) => <Link key={c.id} to={`/l/${c.id}`} className={`fcd c${i + 1}`}><Photo src={c.photos[0]} area={c.district} eager /><span className="b"><span className="pr">{price(c.price)}<small> {per(c.deal)}</small></span><span className="el">{[tinyTitle(c.rooms), c.m2 && `${size(c.m2)} м²`].filter(Boolean).join(', ')}</span><span className="mut el">{spot(c)}</span></span></Link>)}
      <div className="dock"><div className="hint">{can && to ? <span><IconMouse size={18} className="ms-i" /><IconArrowDown size={18} className="ar-i" />{flat ? wide ? 'Листайте: долетим до квартиры' : 'Листайте' : wide ? 'Листайте: долетим до района' : 'Листайте'}</span> : <i />}<button type="button" onClick={toList}>{wide ? 'Сразу к квартирам' : 'К квартирам'}<IconArrowDown size={18} /></button></div>{form}</div>
      {can && to && <>
        <div className="stp" data-s="a"><Big l={[district(d)]} /><p>{flat ? `Сейчас в этом районе ${flats(f!.n)}` : `Сейчас здесь ${flats(f!.n)}`}</p>{!flat && <Link className="btn wh" to={`/search?deal=rent&d=${encodeURIComponent(d!)}`}>Смотреть квартиры<IconArrowRight size={20} /></Link>}</div>
        {flat && street && <div className="stp" data-s="b"><Big l={[street]} /><p>{foot ? `${foot.name[0].toUpperCase()}${foot.name.slice(1)}: ${foot.min} мин пешком` : 'Посмотрите улицу'}</p></div>}
        {flat && <><div className="stp" data-s="c"><Big l={['Этот дом']} /><p>{flat.floor != null && flat.floor > 0 ? flat.total_floors ? `${flat.floor} этаж из ${flat.total_floors}. Откройте дверь` : `${flat.floor} этаж. Откройте дверь` : 'Откройте дверь'}</p></div>
          {[0, 1, 2].map((i) => <div key={i} className="rm" data-r={i + 1}><img src={flat.photos[i]} alt="" /><div className="sh" /></div>)}
          <div className="rmt" data-t="1"><Big l={[tinyTitle(flat.rooms)]} /><div className="fx"><Fact b={price(flat.price)} t={flat.deal === 'sale' ? 'цена' : 'в месяц'} />{flat.m2 && <Fact b={`${size(flat.m2)} м²`} t="площадь" />}{flat.price_m2 && flat.deal === 'sale' ? <Fact b={price(flat.price_m2)} t="за м²" /> : flat.rooms != null && flat.rooms > 0.5 && <Fact b={comma(flat.rooms)} t="комнаты" />}</div></div>
          <div className="rmt" data-t="2"><Big l={[near(flat)]} /><div className="fx">{has.map((x) => <Fact key={x} b={x} t="есть" />)}{!has.length && <Fact b={line(flat)} t={spot(flat)} />}</div></div>
          <div className="rmt" data-t="3"><Big l={[price(flat.price)]} /><div className="fx"><Link className="btn wh" to={`/l/${flat.id}`}>Смотреть квартиру<IconArrowRight size={20} /></Link></div></div></>}
      </>}
      <div className="prg" aria-hidden><i /></div>
    </div></section>
  )
}

export interface Ask { deal: 'rent' | 'sale'; q: string; max: string; rooms: string; area: string }
export const toFilters = (a: Ask) => ({ ...emptyFilters(a.deal), q: a.q.trim(), price_max: Number(a.max) || null, districts: a.area ? [a.area] : [], rooms: !a.rooms ? [] : a.rooms === '0.5' || a.rooms === '4' ? [+a.rooms] : [+a.rooms, +a.rooms + 0.5] })
export const Deals = ({ v, set }: { v: string; set: (d: 'rent' | 'sale') => void }) => <div className="seg" role="group" aria-label="Что ищете">{([['rent', 'Снять||жильё'], ['sale', 'Купить']] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={v === k} onClick={() => set(k)}>{t}</button>)}</div>
export function AskForm({ a, set, n, go }: { a: Ask; set: (p: Partial<Ask>) => void; n: number | null; go: () => void }) {
  const wide = useWide()
  const show = <button className="btn pri">{wide && <IconSearch size={20} />}{n == null ? 'Показать' : n ? `Показать ${num(n)}` : 'Не найдено'}</button>
  return wide ? (
    <form className="sbar" role="search" onSubmit={(e) => { e.preventDefault(); go() }}><Deals v={a.deal} set={(deal) => set({ deal, area: '', max: '' })} />
      <label className="fl wd">Где<input value={a.q} placeholder="Район или улица" onChange={(e) => set({ q: e.target.value })} /></label><i className="dv" />
      <label className="fl">Цена до, €<input inputMode="numeric" value={a.max} placeholder="Любая" onChange={(e) => set({ max: e.target.value.replace(/\D/g, '').slice(0, 7) })} /></label><i className="dv" />
      <label className="fl">Комнаты<select value={a.rooms} onChange={(e) => set({ rooms: e.target.value })}>{[['', 'Любые'], ['0.5', 'Студия'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4+']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>{show}</form>
  ) : (
    <form className="sbar" role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); go() }}><Deals v={a.deal} set={(deal) => set({ deal, area: '' })} />
      <div><label><IconSearch size={21} /><input value={a.q} aria-label="Район или улица" placeholder="Район или улица" enterKeyHint="search" onChange={(e) => set({ q: e.target.value })} /></label>{show}</div></form>
  )
}

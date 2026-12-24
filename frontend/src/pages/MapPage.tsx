import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconAdjustmentsHorizontal, IconChevronLeft, IconList, IconX } from '@tabler/icons-react'
import { api, filterCount, fromQuery, toQuery, type Card, type Filters } from '../api'
import { FilterSheet } from '../Filters'
import { cityName, num, per, place, plural, price, shortTitle } from '../lib'
import { MapView, type Pick } from '../MapView'
import { useStore } from '../store'
import { Heart, Photo, useTitle } from '../ui'

const flats = (n: number) => `${num(n)} ${plural(n, 'квартира', 'квартиры', 'квартир')}`

export default function MapPage() {
  useTitle('Карта')
  const nav = useNavigate()
  useStore()      // redraw the prices when the currency changes
  const [sp, setSp] = useSearchParams()
  const { f, sort } = useMemo(() => fromQuery(sp), [sp])
  const [sheet, setSheet] = useState(false)
  const [n, setN] = useState<{ see: number; all: number; vague: number[] } | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const [on, setOn] = useState<number | null>(null)
  const go = (x: Filters) => { setPick(null); setOn(null); setSp(new URLSearchParams(toQuery(x, sort)), { replace: true }) }
  const choose = useCallback((p: Pick | null) => { setPick(p); setOn(p?.ids.length ? p.ids[0] : null) }, [])
  const k = filterCount(f)
  return (
    <main className="mapp">
      <MapView f={f} picked={on} onPick={choose} onCount={(see, all, vague) => setN({ see, all, vague })} onPolygon={(polygon) => go({ ...f, polygon })} />
      <header className="map-top">
        <button className="mapb" aria-label="Назад" onClick={() => (history.state?.idx > 0 ? nav(-1) : nav(`/search?${toQuery(f, sort)}`))}><IconChevronLeft size={26} /></button>
        <button className="map-cap" onClick={() => setSheet(true)}><b>{f.deal === 'sale' ? 'Продажа' : 'Аренда'}, {cityName(f.city)}</b><small>{n ? flats(n.all) : 'Ищем...'}{f.polygon.length > 0 && ' в обведённой зоне'}</small></button>
        <button className={`mapb ${k ? 'on' : ''}`} aria-label={`Фильтры${k ? `: ${k}` : ''}`} onClick={() => setSheet(true)}><IconAdjustmentsHorizontal size={24} />{k > 0 && <i>{k}</i>}</button>
      </header>
      <AnimatePresence>
        {pick ? <Picked key={pick.ids.join()} p={pick} onClose={() => choose(null)} onShow={setOn} />
          : <motion.div key="list" className="map-list" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}><button className="btn dark" onClick={() => nav(`/search?${toQuery(f, sort)}`)}><IconList size={22} />Списком{n && n.see > 0 && <small>{num(n.see)} на экране</small>}</button>{n && n.vague.length > 0 && <button className="map-vague" onClick={() => choose({ ids: n.vague, title: 'Район не указан', note: 'В этих объявлениях нет ни адреса, ни района' })}>Район не указан: {num(n.vague.length)}</button>}</motion.div>}
      </AnimatePresence>
      <FilterSheet open={sheet} onClose={() => setSheet(false)} value={f} apply={go} />
    </main>
  )
}

function Picked({ p, onClose, onShow }: { p: Pick; onClose: () => void; onShow: (id: number) => void }) {
  const [items, setItems] = useState<Card[] | null>(null)
  const [i, setI] = useState(0)
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => { api<{ items: Card[] }>('/api/listings/batch', { body: { ids: p.ids.slice(0, 60) } }).then((r) => setItems(r.items)).catch(() => setItems([])) }, [p])
  const scroll = () => {
    const el = row.current!, w = (el.firstElementChild as HTMLElement).offsetWidth + 10, x = Math.round(el.scrollLeft / w)
    if (x !== i && items?.[x]) { setI(x); onShow(items[x].id) }
  }
  return (
    <motion.section className="picked" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
      {(p.title || p.ids.length > 1) && <div className="picked-h"><span><b>{p.title} · {flats(p.ids.length)}</b>{p.note && <small>{p.note}</small>}</span></div>}
      <button className="mapb picked-x" onClick={onClose} aria-label="Закрыть"><IconX size={20} /></button>
      <div className={`picked-r ${p.ids.length > 1 ? 'many' : ''}`} ref={row} onScroll={scroll}>{items ? items.map((c) => (
        <article key={c.id}><Link to={`/l/${c.id}`}><Photo src={c.photos[0]} /><span><b>{price(c.price)}<small>{per(c.deal)}</small></b><em>{shortTitle(c)}</em><small>{c.address || place(c)}</small></span></Link><Heart id={c.id} /></article>
      )) : <article className="sk" />}{items?.length === 0 && <article className="off">Не удалось загрузить. Попробуйте ещё раз</article>}</div>
    </motion.section>
  )
}

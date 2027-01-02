import { peek } from './peek'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconX } from '@tabler/icons-react'
import { api, type Card } from './api'
import { flats, line, per, price, spot } from './lib'
import type { Pick } from './MapView'
import { Heart, Photo } from './ui'

/** Cards at the bottom of the map: swiping them lights their prices, a tap on a price brings its card. */
export function Strip({ items, on, onShow }: { items: Card[]; on: number | null; onShow: (c: Card) => void }) {
  const row = useRef<HTMLDivElement>(null), mine = useRef(0), lock = useRef(0)
  const step = () => (row.current!.firstElementChild as HTMLElement).offsetWidth + 10
  const i = items.findIndex((c) => c.id === on)
  useEffect(() => {
    if (i < 0 || !row.current || mine.current === on) return
    lock.current = Date.now() + 700
    row.current.scrollTo({ left: i * step(), behavior: 'smooth' })
  }, [on, i]) // eslint-disable-line react-hooks/exhaustive-deps
  const scroll = () => {
    if (Date.now() < lock.current || !items.length) return
    const c = items[Math.max(0, Math.min(items.length - 1, Math.round(row.current!.scrollLeft / step())))]
    if (c && c.id !== on) { mine.current = c.id; onShow(c) }
  }
  return (
    <div className="strip hs" ref={row} onScroll={scroll}>{items.map((c) => (
      <article key={c.id} className={c.id === on ? 'on' : ''}><Link to={`/l/${c.id}`} onClick={peek(c)}><Photo src={c.photos[0]} area={c.district} /><span><span className="pr">{price(c.price)}{c.price != null && <small> {per(c.deal)}</small>}</span><span className="el">{line(c)}</span><span className="mut el">{spot(c)}</span></span></Link><Heart id={c.id} className="ib" /></article>
    ))}</div>
  )
}

/** The flats behind a tapped price, a group or a district. */
export function Picked({ p, on, onClose, onShow }: { p: Pick; on: number | null; onClose: () => void; onShow: (c: Card) => void }) {
  const [items, setItems] = useState<Card[] | null>(null)
  useEffect(() => { let live = true; setItems(null); api<{ items: Card[] }>('/api/listings/batch', { body: { ids: p.ids.slice(0, 60) } }).then((r) => live && setItems(r.items)).catch(() => live && setItems([])); return () => { live = false } }, [p])
  return (
    <section className={`picked ${p.ids.length > 1 ? 'many' : ''}`}>
      <div className="picked-h">{(p.title || p.ids.length > 1) && <span><b>{[p.title, flats(p.ids.length)].filter(Boolean).join(' · ')}</b>{p.note && <small>{p.note}</small>}</span>}<button className="mapb" onClick={onClose} aria-label="Закрыть"><IconX size={20} /></button></div>
      {items?.length === 0 ? <p className="off">Не удалось загрузить. Попробуйте ещё раз</p> : items ? <Strip items={items} on={on} onShow={onShow} /> : <div className="strip hs"><article className="sk" /></div>}
    </section>
  )
}

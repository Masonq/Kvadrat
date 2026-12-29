import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconMinus, IconPlus, IconX } from '@tabler/icons-react'
import type { Card } from './api'
import { MAP, X, Y } from './geo'
import { lang } from './i18n'
import { KMap, type KMapHandle } from './kmap'
import { line, per, price, spot } from './lib'
import { Credit, Photo } from './ui'

/** The light map beside the list of the home page: prices of the flats that are in the list now. */
export default function CityMap({ items, on, setOn }: { items: Card[]; on: number | null; setOn: (id: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null), over = useRef<HTMLDivElement>(null), km = useRef<KMapHandle | null>(null)
  const [open, setOpen] = useState(false)
  const l = items.filter((c) => c.geo_exact && c.lat != null && c.lng != null && c.price != null)
  const sel = l.find((c) => c.id === on)
  const place = () => {
    const m = km.current, ov = over.current
    if (!m || !ov) return
    const [W, H] = m.size, taken: number[][] = [], card = ov.parentElement!.querySelector<HTMLElement>('.prv')
    const all = ([...ov.children] as HTMLElement[]).map((el) => ({ el, p: m.project(+el.dataset.x!, +el.dataset.y!), s: el.classList.contains('sel') })).sort((a, b) => Number(b.s) - Number(a.s))
    for (const { el, p: [x, y], s } of all) {
      const w = 14 + el.textContent!.length * 5, out = x < 30 || y < 24 || x > W - 30 || y > H - 24 || (!s && !!card && x < 50 + card.offsetWidth && y > H - 40 - card.offsetHeight)
      if (out) { el.style.visibility = 'hidden'; continue }
      const hit = taken.some((q) => Math.abs(q[0] - x) < q[2] + w && Math.abs(q[1] - y) < 34)
      el.classList.toggle('dot', hit)
      if (!hit) taken.push([x, y, w])
      el.style.transform = `translate(${x}px,${y}px)`; el.style.zIndex = s ? '999' : hit ? '1' : '10'; el.style.visibility = 'visible'
    }
  }
  const put = useRef(place)
  put.current = place
  useEffect(() => {
    const w = box.current!.clientWidth
    const m = (km.current = KMap(box.current!, { data: MAP, x: 420, y: -330, z: Math.min(0.26, Math.max(0.15, w / 4300)), lat: lang !== 'ru', onMove: () => put.current() }))
    const io = new IntersectionObserver(([e]) => m.sleep(!e.isIntersecting)); io.observe(box.current!)
    return () => { io.disconnect(); m.destroy(); km.current = null }
  }, [])
  const key = l.map((c) => c.id).join(), first = useRef(true)
  useEffect(() => {
    if (l.length) km.current?.fit(l.map((c) => [X(c.lng!), Y(c.lat!)]), 80, first.current ? 0 : undefined)
    if (l.length) first.current = false
    setOpen(false)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    put.current()
    const m = km.current
    if (!sel || !m) return
    const x = X(sel.lng!), y = Y(sel.lat!), [a, b] = m.project(x, y), [W, H] = m.size
    if (a < 50 || b < 40 || a > W - 50 || b > H - 40) m.fly({ x, y })
  }, [on, open, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mapw">
      <div ref={box} className="fill" data-bad="Карта не загрузилась. Обновите страницу" role="application" aria-label="Карта Белграда, её можно двигать мышью" />
      <div className="kov" ref={over}>{l.map((c) => <button type="button" key={c.id} className={`pin ${on === c.id ? 'sel' : ''}`} data-x={X(c.lng!)} data-y={Y(c.lat!)} aria-label={`${price(c.price)}, ${line(c)}, ${spot(c)}`} onClick={() => { setOn(c.id); setOpen(true) }}><i /><span>{price(c.price)}</span></button>)}</div>
      <div className="zm"><button type="button" aria-label="Приблизить" onClick={() => km.current?.zoom(1.6)}><IconPlus size={20} /></button><button type="button" aria-label="Отдалить" onClick={() => km.current?.zoom(1 / 1.6)}><IconMinus size={20} /></button></div>
      {open && sel && <div className="prv"><button type="button" className="ib" aria-label="Закрыть" onClick={() => { setOpen(false); setOn(null) }}><IconX size={18} /></button>
        <Link to={`/l/${sel.id}`}><Photo src={sel.photos[0]} area={sel.district} /><span><span className="pr">{price(sel.price)}<small> {per(sel.deal)}</small></span><span>{line(sel)}</span><span className="mut el">{spot(sel)}</span></span></Link></div>}
      <Credit />
    </div>
  )
}

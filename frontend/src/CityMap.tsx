import { peek } from './peek'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconMinus, IconPlus, IconX } from '@tabler/icons-react'
import type { Card } from './api'
import { MAP, X, Y } from './geo'
import { lang } from './i18n'
import type { KMapHandle, KView } from './kmap'
import { line, per, price, spot } from './lib'
import { Credit, Photo } from './ui'

const MID = { x: 420, y: -330 }, WIDE_M = 4520      // the middle of the ready picture and how many metres it is wide
const scale = (w: number) => Math.max(w / WIDE_M, Math.min(0.26, Math.max(0.15, w / 4300)))
let moved = 0      // when the page was scrolled last

/** The light map beside the list of the home page. Until somebody touches it, it is a ready picture with prices over it:
    it counts nothing, so the scroll stays smooth. The live map comes when the mouse rests on it or something on it is pressed. */
export default function CityMap({ items, on, setOn }: { items: Card[]; on: number | null; setOn: (id: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null), over = useRef<HTMLDivElement>(null), pic = useRef<HTMLImageElement>(null)
  const km = useRef<KMapHandle | null>(null), waking = useRef<Promise<KMapHandle | null> | null>(null), gone = useRef(false)
  const [open, setOpen] = useState(false)
  const l = items.filter((c) => c.geo_exact && c.lat != null && c.lng != null && c.price != null)
  const sel = l.find((c) => c.id === on)
  const size = (): [number, number] => [box.current!.clientWidth, box.current!.clientHeight]
  const project = (x: number, y: number): [number, number] => {
    if (km.current?.ready) return km.current.project(x, y)
    const [w, h] = size(), z = scale(w)
    return [(x - MID.x) * z + w / 2, (MID.y - y) * z + h / 2]
  }
  const place = () => {
    const ov = over.current
    if (!ov || !box.current) return
    const [W, H] = size(), taken: number[][] = [], card = ov.parentElement!.querySelector<HTMLElement>('.prv')
    const cw = card?.offsetWidth || 0, ch = card?.offsetHeight || 0
    const all = ([...ov.children] as HTMLElement[]).map((el) => ({ el, p: project(+el.dataset.x!, +el.dataset.y!), s: el.classList.contains('sel') })).sort((a, b) => Number(b.s) - Number(a.s))
    for (const { el, p: [x, y], s } of all) {
      const w = 14 + el.textContent!.length * 5, out = x < 30 || y < 24 || x > W - 30 || y > H - 24 || (!s && !!card && x < 50 + cw && y > H - 40 - ch)
      if (out) { el.style.visibility = 'hidden'; continue }
      const hit = taken.some((q) => Math.abs(q[0] - x) < q[2] + w && Math.abs(q[1] - y) < 34)
      el.classList.toggle('dot', hit)
      if (!hit) taken.push([x, y, w])
      el.style.transform = `translate(${x}px,${y}px)`; el.style.zIndex = s ? '999' : hit ? '1' : '10'; el.style.visibility = 'visible'
    }
  }
  const put = useRef(place)
  put.current = place
  const wake = () => (waking.current ??= import('./kmap').then(({ KMap }) => new Promise<KMapHandle | null>((done) => {
    if (gone.current || !box.current) return done(null)
    const m: KMapHandle = (km.current = KMap(box.current, { data: MAP, ...MID, z: scale(box.current.clientWidth), soft: true, lat: lang !== 'ru', onMove: () => m?.ready && put.current(),
      onReady: () => { setTimeout(() => { if (pic.current) pic.current.style.display = 'none' }, 400); done(m) }, onBad: () => done(null) }))
  })).catch(() => { waking.current = null; return null }))
  const later = (f: (m: KMapHandle) => void) => { wake().then((m) => m && !gone.current && f(m)) }
  const fly = (v: Partial<KView>) => later((m) => m.fly(v))

  useEffect(() => {
    gone.current = false
    const el = box.current!, fit = () => { if (pic.current) pic.current.style.width = `${WIDE_M * scale(el.clientWidth)}px`; put.current() }
    const ro = new ResizeObserver(fit), sc = () => { moved = performance.now() }
    ro.observe(el); fit()
    addEventListener('scroll', sc, { passive: true })
    let t = 0
    const rest = () => { clearTimeout(t); t = window.setTimeout(() => { if (performance.now() - moved > 500) wake() }, 250) }, down = () => { wake() }, out = () => clearTimeout(t)
    el.addEventListener('pointermove', rest, { passive: true }); el.addEventListener('pointerleave', out); el.addEventListener('pointerdown', down)
    const io = new IntersectionObserver(([e]) => km.current?.sleep(!e.isIntersecting)); io.observe(el)
    return () => { gone.current = true; clearTimeout(t); ro.disconnect(); io.disconnect(); removeEventListener('scroll', sc); el.removeEventListener('pointermove', rest); el.removeEventListener('pointerleave', out); el.removeEventListener('pointerdown', down); km.current?.destroy(); km.current = null; waking.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // another question: show all the found flats. The very first answer stays on the picture
  const key = l.map((c) => c.id).join(), first = useRef(true)
  useEffect(() => {
    setOpen(false)
    if (!l.length) return
    if (first.current) { first.current = false; return }
    later((m) => m.fit(l.map((c) => [X(c.lng!), Y(c.lat!)]), 80))
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    put.current()
    if (!sel) return
    // a flat outside the map: go there, but only when the mouse has stopped on its card and the page stands still
    const t = setTimeout(() => {
      const x = X(sel.lng!), y = Y(sel.lat!), [a, b] = project(x, y), [W, H] = size()
      if (performance.now() - moved > 500 && (a < 50 || b < 40 || a > W - 50 || b > H - 40)) fly({ x, y })
    }, open ? 0 : 350)
    return () => clearTimeout(t)
  }, [on, open, key]) // eslint-disable-line react-hooks/exhaustive-deps
  const zoom = (k: number) => later((m) => m.zoom(k))
  return (
    <div className="mapw">
      <div ref={box} className="fill" data-bad="Карта не загрузилась. Обновите страницу" role="application" aria-label="Карта Белграда, её можно двигать мышью"><img ref={pic} className="kpic" src={lang === 'ru' ? '/art/map-ru.webp' : '/art/map-lat.webp'} alt="" decoding="async" loading="lazy" draggable={false} /></div>
      <div className="kov" ref={over}>{l.map((c) => <button type="button" key={c.id} className={`pin ${on === c.id ? 'sel' : ''}`} data-x={X(c.lng!)} data-y={Y(c.lat!)} aria-label={`${price(c.price)}, ${line(c)}, ${spot(c)}`} onClick={() => { moved = 0; setOn(c.id); setOpen(true) }}><i /><span>{price(c.price)}</span></button>)}</div>
      <div className="zm"><button type="button" aria-label="Приблизить" onClick={() => zoom(1.6)}><IconPlus size={20} /></button><button type="button" aria-label="Отдалить" onClick={() => zoom(1 / 1.6)}><IconMinus size={20} /></button></div>
      {open && sel && <div className="prv"><button type="button" className="ib" aria-label="Закрыть" onClick={() => { setOpen(false); setOn(null) }}><IconX size={18} /></button>
        <Link to={`/l/${sel.id}`} onClick={peek(sel)}><Photo src={sel.photos[0]} area={sel.district} /><span><span className="pr">{price(sel.price)}<small> {per(sel.deal)}</small></span><span>{line(sel)}</span><span className="mut el">{spot(sel)}</span></span></Link></div>}
      <Credit />
    </div>
  )
}

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IconBuilding, IconKey, IconMap2, IconSearch, IconTool, IconX } from '@tabler/icons-react'
import type { Card } from './api'
import type { Ask } from './Ask'
import { ROOMS, RowCard, place, roomsText } from './HomeTop'
import { district, flats, nice, num, sum, toCur } from './lib'
import { Logo } from './Logo'
import { usePrices } from './prices'
import { Sheet } from './Sheet'
import { Failed } from './ui'

const WIPE = { q: '', max: '', rooms: '', area: '', chip: false }

/** The phone header of the home page: the name, sections, a line with the search. It is sticky with a negative top, so below the top of the page only the search stays; nobody listens to the scroll. */
export function PhoneHead({ a: kept, set: save, n, areas }: { a: Ask; set: (p: Partial<Ask>) => void; n: number | null; areas: { id: string; n: number }[] }) {
  const [open, setOpen] = useState(false)
  // while a finger leads the slider only this window is drawn anew; the page gets the price when it rests
  const [led, setLed] = useState<string | null>(null), rest = useRef(0)
  const a = led == null ? kept : { ...kept, max: led }
  const set = (p: Partial<Ask>) => { clearTimeout(rest.current); setLed(null); save(led == null ? p : { max: led, ...p }) }
  useEffect(() => () => clearTimeout(rest.current), [])
  const was = useRef(''), id = useId()
  const now = [a.q, a.area, a.max, a.rooms].join('|'), any = !!(a.q.trim() || a.area || a.max || a.rooms)
  const top = () => scrollTo({ top: 0, behavior: 'instant' })
  const close = () => { if (led != null) set({}); setOpen(false); if (was.current !== now) top() }      // a new answer starts at the top of the page
  const ask = (p: Partial<Ask>) => set({ ...p, chip: false })
  const pick = usePrices(a, areas, open)
  const { lo, hi, step } = pick, v = Math.min(hi, Math.max(lo, +a.max || hi)), at = ((v - lo) / (hi - lo)) * 100
  const max = (x: number) => { const m = x >= hi ? '' : String(Math.max(lo, x)); if (m === a.max) return; setLed(m); clearTimeout(rest.current); rest.current = window.setTimeout(() => { setLed(null); save({ max: m, chip: false }) }, 160) }
  const top_ = a.max ? `до ${sum(+a.max)}` : 'любая', most = Math.max(1, ...pick.bins)
  const bars = pick.bins.map((k, i) => <i key={i} style={{ height: k ? `${12 + (88 * k) / most}%` : 2 }} />), shown = led == null ? n ?? pick.total : pick.total
  const Tab = ({ deal, icon: I, children }: { deal: 'rent' | 'sale'; icon: typeof IconKey; children: ReactNode }) => (
    <button type="button" aria-pressed={a.deal === deal} onClick={() => a.deal !== deal && ask({ deal, area: '', max: '' })}><I size={24} stroke={1.5} />{children}</button>)
  return <>
    <header className="mh">
      <div className="mh-1"><Link to="/" className="logo"><Logo h={38} /></Link><Link to="/post" className="mh-a">Разместить</Link></div>
      <nav className="mh-t" aria-label="Разделы">{Tab({ deal: 'rent', icon: IconKey, children: <span>Снять||жильё</span> })}{Tab({ deal: 'sale', icon: IconBuilding, children: <span>Купить</span> })}<Link to="/services"><IconTool size={24} stroke={1.5} /><span>Мастера</span></Link></nav>
      <div className="mh-s"><button type="button" className="mh-p" aria-haspopup="dialog" onClick={() => { was.current = now; setOpen(true) }}><IconSearch size={22} stroke={2} /><span><b>{place(a) || 'Весь Белград'}</b><small>{a.max ? `до ${sum(+a.max)}` : 'Любая цена'} · {roomsText(a) || 'любые комнаты'}</small></span></button>
        {any && <button type="button" className="mh-x" aria-label="Сбросить условия" onClick={() => { set(WIPE); top() }}><IconX size={20} stroke={1.8} /></button>}</div>
    </header>
    <Sheet open={open} onClose={close} title={a.deal === 'sale' ? 'Купить квартиру' : 'Снять квартиру'} foot={<>
      <button type="button" className="btn sec" onClick={() => set(WIPE)}>Сбросить</button>
      <button form={id} className="btn pri">{shown == null ? 'Показать' : shown ? `Показать ${num(shown)}` : 'Не найдено'}</button></>}>
      <form id={id} className="ms-f" role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); if (led != null) set({}); setOpen(false); top() }}>
        <div className="dz"><label className="fw"><IconSearch size={21} stroke={1.8} /><input value={place(a)} aria-label="Район или улица" placeholder="Район или улица" autoComplete="off" enterKeyHint="search" onChange={(e) => ask({ q: e.target.value, area: '' })} /></label>
          <div className="dg" role="group" aria-label="Районы">{pick.areas.map((x) => <button type="button" key={x.id} className={x.n === 0 ? 'nil' : ''} aria-pressed={x.id ? a.area === x.id : !a.area && !a.q.trim()} onClick={() => ask({ area: x.id, q: '' })}><span><b>{x.id ? district(x.id) : 'Весь Белград'}</b><small>{x.from == null ? '\u00a0' : `от ${sum(x.from)}`}</small></span><em>{x.n == null ? '' : num(x.n)}</em></button>)}</div></div>
        <div className="lh"><h3>Цена</h3><output>{top_}</output></div>
        <div className="pg"><div className="pgb" aria-hidden>{bars}</div><div className="pgb lit" aria-hidden style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{bars}</div>
          <input type="range" aria-label="Цена до" aria-valuetext={top_} min={lo} max={hi} step={step} value={v} disabled={!pick.ready} onChange={(e) => max(+e.target.value)} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); max(Math.round((lo + ((e.clientX - b.left - 14) / (b.width - 28)) * (hi - lo)) / step) * step) }} /></div>
        <p className="us">{pick.usual ? `Чаще всего ${num(nice(toCur(pick.usual[0])))}–${sum(pick.usual[1])}` : '\u00a0'}</p>
        <div className="lh"><h3>Комнаты</h3></div>
        <div className="sgm" role="group" aria-label="Комнаты">{ROOMS.map(([k, t]) => <button type="button" key={k} aria-pressed={a.rooms === k} onClick={() => ask({ rooms: k })}>{t}</button>)}</div>
      </form>
    </Sheet>
  </>
}

/** What was found, in two columns; stands in the place of the rows while something is asked. */
export function PhoneFound({ d, err, old, wipe, again }: { d: { total: number; items: Card[] } | null; err: boolean; old: boolean; wipe?: () => void; again: () => void }) {
  if (err && (old || !d)) return <section className="fnd"><Failed retry={again} /></section>
  return (
    <section className="fnd" aria-label="Объявления" aria-busy={old}><h2 aria-live="polite">{!d ? 'Ищем...' : d.total ? flats(d.total) : 'Ничего не нашлось'}</h2>
      {d && !d.total ? wipe && <><p className="mut">Поднимите цену или уберите часть условий.</p><button type="button" className="btn sec" onClick={wipe}>Сбросить условия</button></>
        : <div className={`fnd-g ${old ? 'old' : ''}`}>{d ? d.items.slice(0, 8).map((c, i) => <RowCard key={c.id} c={c} eager={i < 4} />) : [0, 1, 2, 3].map((i) => <div key={i}><div className="rp sk" /><div className="rt"><i className="sk ln w40" /><i className="sk ln w60" /><i className="sk ln w60" /></div></div>)}</div>}
    </section>
  )
}
export const PhoneMore = ({ total, query }: { total: number | null; query: string }) => (
  <div className="mb-2"><Link to={`/search?${query}`} className="btn drk">{total === 1 ? flats(1) : total ? `Все ${flats(total)}` : 'Все квартиры'}</Link><Link to={`/map?${query}`} className="btn sec"><IconMap2 size={21} stroke={1.6} />Карта</Link></div>
)

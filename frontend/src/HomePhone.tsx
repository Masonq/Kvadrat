import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IconBuilding, IconKey, IconMap2, IconSearch, IconTool, IconX } from '@tabler/icons-react'
import type { Card } from './api'
import type { Ask } from './Ask'
import { PRICES, ROOMS, RowCard, place, roomsText } from './HomeTop'
import { district, flats, num, sign, sum } from './lib'
import { Logo } from './Logo'
import { Failed, Sheet } from './ui'

const WIPE = { q: '', max: '', rooms: '', area: '', chip: false }

/** The phone header of the home page: the name, sections, a line with the search. It is sticky with a negative top, so below the top of the page only the search stays; nobody listens to the scroll. */
export function PhoneHead({ a, set, n, areas }: { a: Ask; set: (p: Partial<Ask>) => void; n: number | null; areas: { id: string }[] }) {
  const [open, setOpen] = useState(false)
  const was = useRef(''), id = useId()
  const now = [a.q, a.area, a.max, a.rooms].join('|'), any = !!(a.q.trim() || a.area || a.max || a.rooms)
  const top = () => scrollTo({ top: 0, behavior: 'instant' })
  const close = () => { setOpen(false); if (was.current !== now) top() }      // a new answer starts at the top of the page
  const ask = (p: Partial<Ask>) => set({ ...p, chip: false })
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
      <button form={id} className="btn pri">{n == null ? 'Показать' : n ? `Показать ${num(n)}` : 'Не найдено'}</button></>}>
      <form id={id} className="ms-f" role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); setOpen(false); top() }}>
        <label className="ms-w"><IconSearch size={22} stroke={2} /><input value={place(a)} aria-label="Район или улица" placeholder="Район или улица" autoComplete="off" enterKeyHint="search" onChange={(e) => ask({ q: e.target.value, area: '' })} /></label>
        <Chips name="Районы" v={a.q.trim() ? null : a.area} set={(area) => ask({ area, q: '' })} items={[['', 'Весь Белград'], ...areas.map((x): [string, string] => [x.id, district(x.id)])]} />
        <h3>{sign() === '€' ? 'Цена до' : `Цена до, ${sign()}`}</h3>
        <Chips name="Цена до" v={a.max} set={(max) => ask({ max })} items={[['', 'Любая'], ...PRICES[a.deal].map((x): [string, string] => [String(x), sum(x)])]} />
        <h3>Комнаты</h3>
        <Chips name="Комнаты" v={a.rooms} set={(rooms) => ask({ rooms })} items={ROOMS} />
      </form>
    </Sheet>
  </>
}

function Chips({ name, v, set, items }: { name: string; v: string | null; set: (v: string) => void; items: string[][] }) {
  const box = useRef<HTMLDivElement>(null)
  // the chosen one is in sight when the window opens
  useEffect(() => { const b = box.current!, on = b.querySelector<HTMLElement>('[aria-pressed=true]'); if (on) b.scrollLeft = on.offsetLeft - b.offsetLeft - 20 }, [])
  return <div className="ms-c hs" role="group" aria-label={name} ref={box}>{items.map(([k, t]) => <button type="button" key={k} aria-pressed={v === k} onClick={() => set(k)}>{t}</button>)}</div>
}

/** What was found, in two columns; stands in the place of the rows while something is asked. */
export function PhoneFound({ d, err, old, wipe, again }: { d: { total: number; items: Card[] } | null; err: boolean; old: boolean; wipe?: () => void; again: () => void }) {
  if (err && (old || !d)) return <section className="fnd"><Failed retry={again} /></section>
  return (
    <section className="fnd" aria-label="Объявления" aria-busy={old}><h2 aria-live="polite">{!d ? 'Ищем...' : d.total ? flats(d.total) : 'Ничего не нашлось'}</h2>
      {d && !d.total ? <><p className="mut">Поднимите цену или уберите часть условий.</p>{wipe && <button type="button" className="btn sec" onClick={wipe}>Сбросить условия</button>}</>
        : <div className={`fnd-g ${old ? 'old' : ''}`}>{d ? d.items.slice(0, 8).map((c, i) => <RowCard key={c.id} c={c} eager={i < 4} />) : [0, 1, 2, 3].map((i) => <div key={i}><div className="rp sk" /><div className="rt"><i className="sk ln w40" /><i className="sk ln w60" /><i className="sk ln w60" /></div></div>)}</div>}
    </section>
  )
}
export const PhoneMore = ({ total, query }: { total: number | null; query: string }) => (
  <div className="mb-2"><Link to={`/search?${query}`} className="btn drk">{total === 1 ? flats(1) : total ? `Все ${flats(total)}` : 'Все квартиры'}</Link><Link to={`/map?${query}`} className="btn sec"><IconMap2 size={21} stroke={1.6} />Карта</Link></div>
)

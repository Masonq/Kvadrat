import { peek } from './peek'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowRight, IconBuilding, IconChevronLeft, IconChevronRight, IconHeart, IconKey, IconMapPin, IconMessage, IconSearch, IconTool, IconUser } from '@tabler/icons-react'
import { emptyFilters, toQuery, type Card, type Deal } from './api'
import type { Ask } from './Ask'
import { calm, isWide, useWide } from './device'
import { district, line, num, roomsSize, per, price, sign, spot, sum, tinyTitle, toCur, toEur } from './lib'
import { useStore } from './store'
import { Logo } from './Logo'
import { Photo } from './ui'

type Pop = '' | 'where' | 'price' | 'rooms'
export const PRICES: Record<'rent' | 'sale', number[]> = { rent: [400, 600, 800, 1000, 1500], sale: [100000, 150000, 250000, 400000] }
export const ROOMS = [['', 'Любые'], ['0.5', 'Студия'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4+']]
export const place = (a: Ask) => (a.area ? district(a.area) : a.q)
export const roomsText = (a: Ask) => (!a.rooms ? '' : a.rooms === '4' ? '4+ комнаты' : tinyTitle(+a.rooms))

/** The desktop header of the home page: sections, under them the search. Below the top of the page it folds into one line;
    an observer tells about that, nobody listens to the scroll, and only transform and opacity change. */
export function HomeHead({ a, set, n, areas, all, go }: { all: number; a: Ask; set: (p: Partial<Ask>) => void; n: number | null; areas: { id: string; n: number }[]; go: () => void }) {
  const { badges, user } = useStore()
  const [down, setDown] = useState(false)
  const [pop, setPop] = useState<Pop>('')
  const [act, setAct] = useState(-1)      // the line of the list chosen with the arrows
  const mark = useRef<HTMLSpanElement>(null), form = useRef<HTMLFormElement>(null), where = useRef<HTMLInputElement>(null), mini = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null), tabs = useRef<HTMLElement>(null)
  const from = useRef(0), id = useId()
  const folded = down && !pop
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setDown(!e.isIntersecting))
    io.observe(mark.current!)
    return () => io.disconnect()
  }, [])
  // an open window closes by a press beside it, by Esc and when the page is scrolled
  useEffect(() => {
    if (!pop) return
    from.current = scrollY
    const shut = () => setPop('')
    const press = (e: PointerEvent) => { if (!form.current?.contains(e.target as Node) && !tabs.current?.contains(e.target as Node)) shut() }      // the sections stay where they are: folded, they would slip away from under the press
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { shut(); if (scrollY > 40) requestAnimationFrame(() => mini.current?.focus()) } }
    const scroll = () => { if (Math.abs(scrollY - from.current) > 8) { shut(); if (form.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur() } }
    document.addEventListener('pointerdown', press); document.addEventListener('keydown', esc); addEventListener('scroll', scroll, { passive: true })
    return () => { document.removeEventListener('pointerdown', press); document.removeEventListener('keydown', esc); removeEventListener('scroll', scroll) }
  }, [pop])
  const open = (p: Pop) => { setAct(-1); setPop(p) }
  // the answer stands at the top of the page
  const ask = (p: Partial<Ask>) => { if (scrollY > 0) { from.current = 0; setDown(false); scrollTo({ top: 0, behavior: 'instant' }) } set(p) }
  const pick = (p: Partial<Ask>) => { ask(p); setPop('') }
  const next = (q: string) => form.current?.querySelector<HTMLElement>(q)?.focus({ preventScroll: true })      // the pressed button goes away with its window
  const typed = a.q.trim().toLowerCase()
  const spots = [...(typed ? [] : [{ id: '', n: all }]), ...areas.filter((x) => !typed || (district(x.id) + ' ' + x.id).toLowerCase().includes(typed))]
  const dim = !!pop && (pop !== 'where' || spots.length > 0)      // a street has no hints: no window, nothing to darken
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (pop !== 'where') { open('where'); return }
      const i = Math.max(0, Math.min(spots.length - 1, act + (e.key === 'ArrowDown' ? 1 : -1)))
      setAct(i); list.current?.children[i]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter' && pop === 'where' && spots[act]) { e.preventDefault(); pick({ area: spots[act].id, q: '' }) }
  }
  const where1 = place(a), rooms = roomsText(a)
  const Tab = ({ deal, icon: I, children }: { deal: 'rent' | 'sale'; icon: typeof IconKey; children: ReactNode }) => (
    <button type="button" aria-pressed={a.deal === deal} onClick={() => (a.deal === deal ? setPop('') : pick({ deal, area: '', max: '' }))}><I size={26} stroke={1.5} />{children}</button>)
  const Ic = ({ to, name, dot, children }: { to: string; name: string; dot?: boolean; children: ReactNode }) => <Link to={to} className="hh-i tt" aria-label={dot ? `${name}, есть новые` : name} data-tip={name}>{children}{dot && <em />}</Link>
  return <>
    <span ref={mark} className="hh-mark" />
    <header className={`hh ${folded ? 'mi' : ''}`}>
      <div className="hh-bg" />
      <div className="hh-l">
        <Link to="/" className="logo"><Logo h={48} /></Link>
        <nav ref={tabs} className="hh-t" aria-label="Разделы">{Tab({ deal: 'rent', icon: IconKey, children: <span>Снять||жильё</span> })}{Tab({ deal: 'sale', icon: IconBuilding, children: <span>Купить</span> })}<Link to="/services"><IconTool size={26} stroke={1.5} /><span>Мастера</span></Link></nav>
        <button ref={mini} type="button" className="hh-m" aria-label="Изменить поиск" onClick={() => { open('where'); requestAnimationFrame(() => where.current?.focus({ preventScroll: true })) }}>
          <span>{where1 || 'Весь Белград'}</span><i /><span>{a.max ? `до ${sum(+a.max)}` : 'Любая цена'}</span><i /><span>{rooms || 'Комнаты'}</span><b><IconSearch size={17} stroke={2.4} /></b></button>
        <div className="hh-r"><Link to="/post" className="hh-a">Разместить</Link><Ic to="/favorites" name="Избранное"><IconHeart size={20} stroke={1.6} /></Ic><Ic to="/chats" name="Сообщения" dot={badges.chats > 0}><IconMessage size={20} stroke={1.6} /></Ic><Ic to="/profile" name={user ? 'Профиль' : 'Войти'} dot={badges.notices > 0}><IconUser size={20} stroke={1.6} /></Ic></div>
      </div>
      <form ref={form} className={`hh-f ${pop ? 'on' : ''}`} role="search" onSubmit={(e) => { e.preventDefault(); setPop(''); (document.activeElement as HTMLElement)?.blur(); go() }}>
        <label className={`sg ${pop === 'where' ? 'op' : ''}`}><span>Где</span><input ref={where} value={where1} placeholder="Район или улица" autoComplete="off" role="combobox" aria-expanded={pop === 'where'} aria-controls={`${id}l`} aria-autocomplete="list" aria-activedescendant={pop === 'where' && act >= 0 ? `${id}${act}` : undefined}
          onFocus={(e) => { open('where'); e.target.select() }} onClick={() => pop !== 'where' && open('where')} onKeyDown={keys} onChange={(e) => { ask({ q: e.target.value, area: '' }); open('where') }} /></label>
        {pop === 'where' && spots.length > 0 && <div className="hh-p pw"><div id={`${id}l`} ref={list} role="listbox" aria-label="Районы">{spots.map((x, i) => (
          <button type="button" key={x.id} id={`${id}${i}`} role="option" aria-selected={a.area === x.id && !a.q} tabIndex={-1} className={i === act ? 'act' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pick({ area: x.id, q: '' })}><i><IconMapPin size={20} stroke={1.5} /></i><span>{x.id ? district(x.id) : 'Весь Белград'}</span><em>{num(x.n)}</em></button>))}</div></div>}
        <label className={`sg ${pop === 'price' ? 'op' : ''}`}><span>{sign() === '€' ? 'Цена до' : `Цена до, ${sign()}`}</span><input inputMode="numeric" value={a.max ? num(toCur(+a.max)) : ''} placeholder="Любая" autoComplete="off"
          onFocus={() => open('price')} onClick={() => pop !== 'price' && open('price')} onChange={(e) => { const v = Number(e.target.value.replace(/\D/g, '').slice(0, 9)); ask({ max: v ? String(toEur(v)) : '' }) }} /></label>
        {pop === 'price' && <div className="hh-p pp" role="group" aria-label="Цена до">{PRICES[a.deal].map((v) => <button type="button" key={v} aria-pressed={+a.max === v} onClick={() => { pick({ max: +a.max === v ? '' : String(v) }); next('.rmb') }}>{`до ${sum(v)}`}</button>)}</div>}
        <div className={`sg last ${pop === 'rooms' ? 'op' : ''}`}><button type="button" className="rmb" aria-expanded={pop === 'rooms'} onClick={() => open(pop === 'rooms' ? '' : 'rooms')}><span>Комнаты</span><b className={rooms ? '' : 'mut'}>{rooms || 'Любые'}</b></button>
          {pop === 'rooms' && <div className="hh-p pr2" role="group" aria-label="Комнаты">{ROOMS.map(([v, t]) => <button type="button" key={v} aria-pressed={a.rooms === v} onClick={() => { pick({ rooms: v }); next('.go1') }}>{t}</button>)}</div>}
          <button className="go1" onFocus={() => setPop('')}><IconSearch size={19} stroke={2.2} /><span>{n == null ? 'Показать' : n ? `Показать ${num(n)}` : 'Не найдено'}</span></button></div>
      </form>
    </header>
    <div className={`hh-v ${dim ? 'on' : ''}`} />
  </>
}

export interface Row { id: 'best' | 'center' | 'cheap'; items: Card[] }
const about = (id: Row['id'], deal: Deal) => {
  const f = emptyFilters(deal)
  return id === 'center' ? { t: 'В центре', q: toQuery({ ...f, districts: ['Vračar', 'Stari grad'] }) } : id === 'cheap' ? { t: `До ${sum(700)} в месяц`, q: toQuery({ ...f, price_max: 700 }) } : { t: deal === 'sale' ? 'Квартиры на продажу' : 'Сначала лучшие', q: toQuery(f) }
}
/** Rows of flats right under the header: turned by buttons, a touchpad or a finger. */
export const Rows = ({ rows, deal }: { rows: Row[] | null; deal: Deal }) => (
  <section className="rows" aria-label="Квартиры" aria-busy={!rows}>{rows ? rows.map((r, i) => <Shelf key={deal + r.id} r={r} deal={deal} eager={i < 2} />) : [0, 1].map((i) => <div key={i}><div className="rw-h"><i className="sk ln rw-s" /></div><div className="rw hs">{[0, 1, 2, 3, 4, 5, 6].map((k) => <div key={k}><div className="rp sk" /><div className="rt"><i className="sk ln w40" /><i className="sk ln w60" /><i className="sk ln w60" /></div></div>)}</div></div>)}</section>
)
function Shelf({ r, deal, eager }: { r: Row; deal: Deal; eager: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [end, setEnd] = useState([true, true])      // the first and the last card are in sight
  const { t, q } = about(r.id, deal)
  useEffect(() => {
    const el = box.current!, a = el.firstElementChild!, b = el.lastElementChild!
    const io = new IntersectionObserver((l) => setEnd((x) => l.reduce((s, e) => { const on = e.intersectionRatio > 0.9; return [e.target === a ? on : s[0], e.target === b ? on : s[1]] }, x)), { root: el, threshold: [0, 0.9, 1] })
    io.observe(a); io.observe(b)
    return () => io.disconnect()
  }, [r])
  const turn = (d: number) => box.current!.scrollBy({ left: d * box.current!.clientWidth * 0.8, behavior: calm() ? 'auto' : 'smooth' })
  return (
    <div><div className="rw-h"><Link to={`/search?${q}`}><h2>{t}</h2><i><IconArrowRight size={16} stroke={2} /></i></Link>
      {!(end[0] && end[1]) && <div><button type="button" aria-label={`${t}: назад`} aria-disabled={end[0]} onClick={() => turn(-1)}><IconChevronLeft size={18} stroke={2} /></button><button type="button" aria-label={`${t}: вперёд`} aria-disabled={end[1]} onClick={() => turn(1)}><IconChevronRight size={18} stroke={2} /></button></div>}</div>
      <div className="rw hs" ref={box}>{r.items.map((c, i) => <RowCard key={c.id} c={c} eager={eager && i < (isWide() ? 7 : 3)} />)}</div></div>
  )
}
export function RowCard({ c, eager }: { c: Card; eager: boolean }) {
  const { favs, toggleFav } = useStore()
  const on = favs.has(c.id), wide = useWide()      // a narrow card has no room for the floor and the street
  return (
    <article className="rc"><div className="rp"><Link to={`/l/${c.id}`} onClick={peek(c)} tabIndex={-1} aria-hidden><Photo src={c.photos[0]} area={c.district} eager={eager} /></Link>{c.top && <span className="promo">Реклама</span>}
      <button type="button" className={`rh ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? 'Убрать из избранного' : 'В избранное'} onClick={() => toggleFav(c.id)}><svg width="25" height="25" viewBox="0 0 24 24" aria-hidden><path d="M12 20.3 4.6 13a5 5 0 1 1 7.4-6.6A5 5 0 1 1 19.4 13z" stroke="#fff" strokeWidth="1.7" strokeLinejoin="round" /></svg></button></div>
      <Link to={`/l/${c.id}`} onClick={peek(c)} className="rt"><b>{price(c.price)}{c.price != null && <small> {per(c.deal)}</small>}</b><span>{wide ? line(c) : roomsSize(c)}</span><span className="mut">{wide || !c.district ? spot(c) : district(c.district)}</span></Link></article>
  )
}

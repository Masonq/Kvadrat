import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { IconSearch, IconX } from '@tabler/icons-react'
import { leave } from './back'
import { zonesOf, api, emptyFilters, filterCount, toQuery, type Deal, type Filters } from './api'
import { AMEN, cityName, comma, district, flats, num, sign, sum, toCur, toEur } from './lib'
import { useStore } from './store'
import { Sheet } from './Sheet'
import { Btn } from './ui'

let META: Promise<any> | null = null
export const meta = () => (META ??= api('/api/meta').catch((e) => { META = null; throw e }))
const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v])
const ROOMS: [number, string][] = [[0.5, 'Студия'], [1, '1'], [2, '2'], [3, '3'], [4, '4+']]
const flipRoom = (f: Filters, v: number) => { const vals = v === 0.5 || v === 4 ? [v] : [v, v + 0.5]; return f.rooms.includes(v) ? f.rooms.filter((r) => !vals.includes(r)) : [...f.rooms, ...vals] }

const Num = ({ label, v, set, any = 'Любая' }: { label: string; v?: number | null; set: (n: number | null) => void; any?: string }) => (
  <label className="f">{label}<input inputMode="numeric" value={v ? num(v) : ''} placeholder={any} onChange={(e) => set(Number(e.target.value.replace(/\D/g, '').slice(0, 9)) || null)} /></label>
)
export const Seg = ({ value, set, items }: { value: string; set: (v: string) => void; items: string[][] }) => (
  <div className="seg" role="group">{items.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => set(v)}>{l}</button>)}</div>
)

/** The same questions in two shapes: a column of tick boxes beside the list (`side`) and round buttons in the phone's window. */
function Fields({ f, set, side }: { f: Filters; set: (p: Partial<Filters>) => void; side?: boolean }) {
  const { cur, setCur } = useStore()
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const [m, setM] = useState<any>(null)
  useEffect(() => { meta().then(setM).catch(() => {}) }, [])
  const areas = useMemo(() => {
    const c = m?.counts?.[f.city]?.[f.deal] || {}
    return ((m?.districts?.[f.city] || []) as { name: string }[]).map((d) => ({ name: d.name, n: c[d.name] || 0 })).sort((a, b) => b.n - a.n)
      .filter((d) => !q || (district(d.name) + d.name).toLowerCase().includes(q.trim().toLowerCase()))
  }, [m, f.city, f.deal, q])
  const shown = q || all ? areas : areas.filter((d, i) => i < 7 || f.districts.includes(d.name))
  const One = ({ on, go, children, n }: { on: boolean; go: () => void; children: ReactNode; n?: number }) => (side
    ? <label className="tick"><input type="checkbox" checked={on} onChange={go} /><span>{children}</span>{n != null && <small>{num(n)}</small>}</label>
    : <button type="button" className="chip" aria-pressed={on} onClick={go}>{children}</button>)
  const box = side ? 'ticks' : 'chips'
  return <>
    <Seg value={f.deal} set={(d) => set({ deal: d as Deal, price_min: null, price_max: null })} items={[['rent', 'Аренда'], ['sale', 'Продажа']]} />
    <Seg value={f.city} set={(c) => set({ city: c as any, districts: [], polygon: [], zones: [] })} items={[['beograd', 'Белград'], ['novi-sad', 'Нови-Сад']]} />
    <fieldset><legend>{`Цена${f.deal === 'rent' ? ' в месяц' : ''}`}</legend><div className="cur"><Seg value={cur} set={(c) => setCur(c as any)} items={[['eur', '€'], ['rsd', 'дин']]} /></div>
      <div className="pair"><Num label={`От, ${sign()}`} v={f.price_min && toCur(f.price_min)} set={(v) => set({ price_min: v && toEur(v) })} /><Num label={`До, ${sign()}`} v={f.price_max && toCur(f.price_max)} set={(v) => set({ price_max: v && toEur(v) })} /></div></fieldset>
    <fieldset><legend>Комнаты</legend><div className={side ? 'opts' : 'chips'}>{ROOMS.map(([v, l]) => <button key={v} type="button" className={side ? 'opt' : 'chip'} aria-pressed={f.rooms.includes(v)} onClick={() => set({ rooms: flipRoom(f, v) })}>{l}</button>)}</div></fieldset>
    <fieldset><legend>Площадь, м²</legend><div className="pair"><Num label="От" v={f.m2_min} set={(v) => set({ m2_min: v })} /><Num label="До" v={f.m2_max} set={(v) => set({ m2_max: v })} /></div></fieldset>
    <fieldset><legend>Район</legend>{(all || q) && <label className="mini-search"><IconSearch size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти район" aria-label="Найти район" /></label>}
      <div className={box}>{shown.map((d) => <One key={d.name} on={f.districts.includes(d.name)} n={d.n} go={() => set({ districts: flip(f.districts, d.name) })}>{district(d.name)}</One>)}{m && !shown.length && <p className="soft">Такого района нет</p>}</div>
      {!q && areas.length > 7 && <button type="button" className="linkb" onClick={() => setAll(!all)}>{all ? 'Свернуть' : 'Все районы'}</button>}</fieldset>
    <fieldset><legend>Удобства</legend><div className={box}>{AMEN.map((a) => <One key={a.id} on={f.amenities.includes(a.id)} go={() => set({ amenities: flip(f.amenities, a.id as string) })}>{a.name}</One>)}</div></fieldset>
    <fieldset><legend>Объявления</legend><div className={box}><One on={!!f.direct} go={() => set({ direct: !f.direct })}>Только проверенные</One><One on={!!f.with_photo} go={() => set({ with_photo: !f.with_photo })}>Только с фото</One></div></fieldset>
  </>
}

/** Desktop: always in sight, every change works at once; typing waits for a short pause. */
export function FilterSide({ value, apply }: { value: Filters; apply: (f: Filters) => void }) {
  const [f, setF] = useState(value)
  const last = useRef(toQuery(value)), t = useRef(0), key = toQuery(value)
  useEffect(() => { if (key !== last.current) { last.current = key; clearTimeout(t.current); setF(value) } }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(t.current), [])
  const set = (p: Partial<Filters>) => {
    const n = { ...f, ...p }
    setF(n); clearTimeout(t.current)
    const go = () => { last.current = toQuery(n); apply(n) }
    if (['price_min', 'price_max', 'm2_min', 'm2_max'].some((k) => k in p) && !('deal' in p)) t.current = window.setTimeout(go, 450); else go()
  }
  return <aside className="side-f" aria-label="Фильтры"><Fields f={f} set={set} side /></aside>
}

/** What is chosen now; a tap takes one condition away. */
export function Chosen({ f, apply }: { f: Filters; apply: (f: Filters) => void }) {
  const l: [string, Partial<Filters>][] = []
  if (f.q) l.push([f.q, { q: '' }])
  if (f.city !== 'beograd') l.push([cityName(f.city), { city: 'beograd', districts: [], polygon: [], zones: [] }])
  const range = (a: string | null, b: string | null) => (a && b ? `${a} – ${b}` : a ? `от ${a}` : `до ${b}`)
  if (f.price_min || f.price_max) l.push([range(f.price_min ? sum(f.price_min) : null, f.price_max ? sum(f.price_max) : null), { price_min: null, price_max: null }])
  for (const [v, t] of ROOMS) if (f.rooms.includes(v)) l.push([v === 0.5 ? t : v === 4 ? '4+ комнаты' : `${comma(v)}-комн.`, { rooms: flipRoom(f, v) }])
  if (f.m2_min || f.m2_max) l.push([`${range(f.m2_min ? num(f.m2_min) : null, f.m2_max ? num(f.m2_max) : null)} м²`, { m2_min: null, m2_max: null }])
  for (const d of f.districts) l.push([district(d), { districts: flip(f.districts, d) }])
  if (f.polygon.length) l.push([zonesOf(f).length > 1 ? 'Обведённые места' : 'Обведённый район', { polygon: [], zones: [] }])
  for (const a of AMEN) if (f.amenities.includes(a.id)) l.push([a.name, { amenities: flip(f.amenities, a.id as string) }])
  if (f.direct) l.push(['Только проверенные', { direct: false }])
  if (f.with_photo) l.push(['Только с фото', { with_photo: false }])
  if (!l.length) return null
  return <div className="chosen">{l.map(([t, p]) => <button key={t} type="button" className="tag" aria-label={`Убрать: ${t}`} onClick={() => apply({ ...f, ...p })}>{t}<IconX size={17} /></button>)}<button type="button" className="linkb" onClick={() => apply(emptyFilters(f.deal))}>Сбросить</button></div>
}

/** The phone's window: the button counts the flats at once, the list changes after the tap. */
export function FilterSheet({ open, onClose, value, apply }: { open: boolean; onClose: () => void; value: Filters; apply: (f: Filters) => void }) {
  const [f, setF] = useState(value)
  const [n, setN] = useState<number | null>(null)
  useEffect(() => { if (open) setF(value) }, [open, value])
  useEffect(() => {
    if (!open) return
    const ac = new AbortController()
    setN(null)
    const t = setTimeout(() => api('/api/count', { body: { filters: f }, signal: ac.signal }).then((r) => setN(r.total)).catch(() => {}), 250)
    return () => { clearTimeout(t); ac.abort() }
  }, [f, open])
  return (
    <Sheet open={open} onClose={onClose} title="Фильтры" foot={<>
      <button className="btn sec" disabled={!filterCount(f)} onClick={() => setF({ ...emptyFilters(f.deal), city: f.city, q: f.q })}>Сбросить</button>
      <Btn onClick={() => { onClose(); leave(() => apply(f)) }} disabled={n === 0}>{n == null ? 'Считаем...' : n ? `Показать ${flats(n)}` : 'Ничего не нашлось'}</Btn>
    </>}><div className="flt"><Fields f={f} set={(p) => setF((x) => ({ ...x, ...p }))} /></div></Sheet>
  )
}

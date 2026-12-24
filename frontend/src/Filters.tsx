import { useEffect, useMemo, useState } from 'react'
import { IconCheck, IconSearch } from '@tabler/icons-react'
import { leave } from './back'
import { api, emptyFilters, type Deal, type Filters } from './api'
import { AMEN, district, num, plural, sign, toCur, toEur } from './lib'
import { useStore } from './store'
import { Btn, Sheet, Switch } from './ui'

let META: Promise<any> | null = null
export const meta = () => (META ??= api('/api/meta').catch((e) => { META = null; throw e }))
const MAX = { rent: 3000, daily: 300, sale: 500000 }
const STEP = { rent: 50, daily: 5, sale: 5000 }

function Range({ f, set }: { f: Filters; set: (p: Partial<Filters>) => void }) {
  const max = MAX[f.deal], step = STEP[f.deal]
  const a = Math.min(f.price_min || 0, max), b = Math.min(f.price_max || max, max)
  return (
    <div className="range">
      <i style={{ left: `${(a / max) * 100}%`, right: `${100 - (b / max) * 100}%` }} />
      <input type="range" aria-label="Цена от" min={0} max={max} step={step} value={a} onChange={(e) => set({ price_min: Math.min(+e.target.value, b - step) || null })} />
      <input type="range" aria-label="Цена до" min={0} max={max} step={step} value={b} onChange={(e) => { const v = Math.max(+e.target.value, a + step); set({ price_max: v >= max ? null : v }) }} />
    </div>
  )
}
const Num = ({ label, v, set, unit }: { label: string; v?: number | null; set: (n: number | null) => void; unit: string }) => (
  <label className="numf"><span>{label}</span><input inputMode="numeric" value={v ? num(v) : ''} placeholder="любая" onChange={(e) => set(Number(e.target.value.replace(/\D/g, '').slice(0, 9)) || null)} /><em>{unit}</em></label>
)

export function FilterSheet({ open, onClose, value, apply }: { open: boolean; onClose: () => void; value: Filters; apply: (f: Filters) => void }) {
  const { cur, setCur } = useStore()
  const [f, setF] = useState(value)
  const [n, setN] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [m, setM] = useState<any>(null)
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }))
  const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v])
  useEffect(() => { if (open) { setF(value); setQ(''); meta().then(setM).catch(() => {}) } }, [open, value])
  useEffect(() => {
    if (!open) return
    const ac = new AbortController()
    setN(null)
    const t = setTimeout(() => api('/api/count', { body: { filters: f }, signal: ac.signal }).then((r) => setN(r.total)).catch(() => {}), 250)
    return () => { clearTimeout(t); ac.abort() }
  }, [f, open])
  const areas = useMemo(() => {
    const c = m?.counts?.[f.city]?.[f.deal] || {}
    return ((m?.districts?.[f.city] || []) as { name: string }[]).map((d) => ({ name: d.name, n: c[d.name] || 0 })).sort((a, b) => b.n - a.n)
      .filter((d) => !q || (district(d.name) + d.name).toLowerCase().includes(q.toLowerCase()))
  }, [m, f.city, f.deal, q])
  return (
    <Sheet open={open} onClose={onClose} title="Фильтры" foot={<>
      <button className="linkb" onClick={() => setF({ ...emptyFilters(f.deal), city: f.city, q: f.q })}>Сбросить</button>
      <Btn onClick={() => { onClose(); leave(() => apply(f)) }} disabled={n === 0}>{n == null ? 'Считаем...' : n ? `Показать ${num(n)} ${plural(n, 'объявление', 'объявления', 'объявлений')}` : 'Ничего не найдено'}</Btn>
    </>}>
      <Seg value={f.deal} set={(d) => set({ deal: d as Deal, price_min: null, price_max: null })} items={[['rent', 'Аренда'], ['sale', 'Продажа']]} />
      <Seg value={f.city} set={(c) => set({ city: c as any, districts: [], polygon: [] })} items={[['beograd', 'Белград'], ['novi-sad', 'Нови-Сад']]} />
      <div className="sec"><h3>Цена{f.deal === 'rent' ? ' в месяц' : ''}</h3><div className="cur"><Seg value={cur} set={(c) => setCur(c as any)} items={[['eur', '€'], ['rsd', 'дин']]} /></div></div>
      <Range f={f} set={set} />
      <div className="two"><Num label="от" v={f.price_min && toCur(f.price_min)} set={(v) => set({ price_min: v && toEur(v) })} unit={sign()} /><Num label="до" v={f.price_max && toCur(f.price_max)} set={(v) => set({ price_max: v && toEur(v) })} unit={sign()} /></div>
      <h3>Комнаты</h3>
      <div className="chips">{[[0.5, 'Студия'], [1, '1'], [2, '2'], [3, '3'], [4, '4+']].map(([v, l]) => {
        const vals = v === 0.5 || v === 4 ? [v as number] : [v as number, (v as number) + 0.5]
        const on = f.rooms.includes(v as number)
        return <button key={l} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set({ rooms: on ? f.rooms.filter((r) => !vals.includes(r)) : [...f.rooms, ...vals] })}>{l}</button>
      })}</div>
      <h3>Площадь</h3>
      <div className="two"><Num label="от" v={f.m2_min} set={(v) => set({ m2_min: v })} unit="м²" /><Num label="до" v={f.m2_max} set={(v) => set({ m2_max: v })} unit="м²" /></div>
      <h3>Район</h3>
      <label className="mini-search"><IconSearch size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти район" aria-label="Найти район" /></label>
      <div className="checks">{areas.slice(0, q || f.districts.length ? 40 : 8).map((d) => {
        const on = f.districts.includes(d.name)
        return <button key={d.name} role="checkbox" aria-checked={on} onClick={() => set({ districts: flip(f.districts, d.name) })}><i>{on && <IconCheck size={15} stroke={3} />}</i>{district(d.name)}<small>{num(d.n)}</small></button>
      })}{m && !areas.length && <p className="soft">Такого района нет</p>}</div>
      <h3>Удобства</h3>
      <div className="chips">{AMEN.map((a) => <button key={a.id} className={`chip ${f.amenities.includes(a.id) ? 'on' : ''}`} aria-pressed={f.amenities.includes(a.id)} onClick={() => set({ amenities: flip(f.amenities, a.id as string) })}>{a.name}</button>)}</div>
      <h3>Дополнительно</h3>
      <Switch on={!!f.direct} set={(v) => set({ direct: v })} label="Только проверенные" text="Размещены на Kvart и прошли модерацию" />
      <Switch on={!!f.with_photo} set={(v) => set({ with_photo: v })} label="Только с фото" />
    </Sheet>
  )
}
export const Seg = ({ value, set, items }: { value: string; set: (v: string) => void; items: string[][] }) => (
  <div className="seg" role="radiogroup">{items.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => set(v)}>{l}</button>)}</div>
)

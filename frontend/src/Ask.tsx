import { IconSearch } from '@tabler/icons-react'
import { emptyFilters } from './api'
import { useWide } from './device'
import { num } from './lib'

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

import { IconSearch } from '@tabler/icons-react'
import { emptyFilters } from './api'
import { num } from './lib'

export interface Ask { deal: 'rent' | 'sale'; q: string; max: string; rooms: string; area: string; chip?: boolean }      // chip: the district was chosen over the list, not in the search
export const toFilters = (a: Ask) => ({ ...emptyFilters(a.deal), q: a.q.trim(), price_max: Number(a.max) || null, districts: a.area ? [a.area] : [], rooms: !a.rooms ? [] : a.rooms === '0.5' || a.rooms === '4' ? [+a.rooms] : [+a.rooms, +a.rooms + 0.5] })
export const Deals = ({ v, set }: { v: string; set: (d: 'rent' | 'sale') => void }) => <div className="seg" role="group" aria-label="Что ищете">{([['rent', 'Снять||жильё'], ['sale', 'Купить']] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={v === k} onClick={() => set(k)}>{t}</button>)}</div>
/** The phone's search; the desktop one is in HomeTop. */
export function AskForm({ a, set, n, go }: { a: Ask; set: (p: Partial<Ask>) => void; n: number | null; go: () => void }) {
  return (
    <form className="sbar" role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); go() }}><Deals v={a.deal} set={(deal) => set({ deal, area: '' })} />
      <div><label><IconSearch size={21} /><input value={a.q} aria-label="Район или улица" placeholder="Район или улица" enterKeyHint="search" onChange={(e) => set({ q: e.target.value })} /></label><button className="btn pri">{n == null ? 'Показать' : n ? `Показать ${num(n)}` : 'Не найдено'}</button></div></form>
  )
}

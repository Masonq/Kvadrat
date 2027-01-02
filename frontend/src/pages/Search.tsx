import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { IconAdjustmentsHorizontal, IconArrowsSort, IconBellPlus, IconClock, IconHomeSearch, IconMap2, IconSearch, IconX } from '@tabler/icons-react'
import { api, emptyFilters, filterCount, fromQuery, toQuery, type Card, type Filters } from '../api'
import { hit, useWide } from '../device'
import { EndlessGrid, useEndless } from '../feed'
import { Chosen, FilterSheet, FilterSide } from '../Filters'
import { errText, flats, readLS, writeLS } from '../lib'
import type { Pick } from '../MapView'
import { Picked } from '../Picked'
import { useStore } from '../store'
import { Empty, Failed, useTitle } from '../ui'

const MapView = lazy(() => import('../MapView').then((m) => ({ default: m.MapView })))
const SORTS = [['best', 'Сначала лучшие'], ['new', 'Сначала новые'], ['price_asc', 'Сначала дешевле'], ['price_desc', 'Сначала дороже'], ['price_m2', 'Цена за м²']]

/** The line where people type a district, a street or a size; remembers the last searches. */
export function Find({ f, go, onFilters, focus: ask }: { f: Filters; go: (f: Filters) => void; onFilters?: () => void; focus?: boolean }) {
  const [text, setText] = useState(f.q || '')
  const [focus, setFocus] = useState(false)
  const [hist, setHist] = useState(() => readLS<string[]>('kvart_hist', []))
  const input = useRef<HTMLInputElement>(null)
  const submit = (q: string) => {
    q = q.trim()
    setText(q); input.current?.blur(); setFocus(false)
    if (q) { const h = [q, ...hist.filter((x) => x !== q)].slice(0, 8); setHist(h); writeLS('kvart_hist', h) }
    go({ ...f, q })
  }
  useEffect(() => setText(f.q || ''), [f.q])
  useEffect(() => { if (ask) input.current?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const n = filterCount(f)
  return (
    <form className="find" onSubmit={(e) => { e.preventDefault(); submit(text) }} role="search">
      <label><IconSearch size={21} /><input ref={input} value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} placeholder="Район или улица" enterKeyHint="search" aria-label="Район, улица или метраж" />
        {text && <button type="button" aria-label="Очистить" onClick={() => submit('')}><IconX size={18} /></button>}</label>
      {onFilters && <button type="button" className="find-f" onClick={onFilters} aria-label={n ? `Фильтры, выбрано ${n}` : 'Фильтры'}><IconAdjustmentsHorizontal size={23} />{n > 0 && <i>{n}</i>}</button>}
      {focus && !text && hist.length > 0 && <div className="hist">{hist.map((h) => <button type="button" key={h} onMouseDown={(e) => { e.preventDefault(); submit(h) }}><IconClock size={18} />{h}</button>)}</div>}
    </form>
  )
}

export default function Search() {
  useTitle('Поиск')
  const nav = useNavigate()
  const wide = useWide()
  const { need, toast } = useStore()
  const [sp, setSp] = useSearchParams()
  const { f, sort } = useMemo(() => fromQuery(sp), [sp])
  const key = toQuery(f, sort)
  const [sheet, setSheet] = useState(false)
  const go = (n: Filters, s = sort) => { setSp(new URLSearchParams(toQuery(n, s)), { replace: true }); writeLS('kvart_last', toQuery({ ...n, q: '' }, s)) }
  useEffect(() => {
    const id = sp.get('saved')
    if (id) api('/api/searches').then((r) => { const s = r.items.find((x: any) => String(x.id) === id); if (s) go({ ...emptyFilters(), ...s.filters }, 'new') }).catch(() => {})
  }, [sp.get('saved')]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { hit('search', key) }, [key])
  const pop = useNavigationType() === 'POP'
  const list = useEndless('s?' + key, (page, signal) => api('/api/search', { body: { filters: f, sort, page, limit: 24 }, signal }), pop)
  // beside the list: the mouse over a card lights its price, a tap on a price opens the card
  const [over, setOver] = useState<Card | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const [on, setOn] = useState<number | null>(null)
  const choose = useCallback((p: Pick | null) => { setPick(p); setOn(p?.ids.length ? p.ids[0] : null) }, [])
  useEffect(() => { setOver(null); choose(null) }, [key, choose])
  const save = () => need(() => api('/api/searches', { body: { filters: f } }).then(() => toast('Поиск сохранён. Сообщим о новых квартирах')).catch((e) => toast(e.message === 'limit' ? 'Можно сохранить до 20 поисков' : errText(e))))
  const Q = ({ on, go: g, t }: { on: boolean; go: () => void; t: string }) => <button type="button" className="chip" aria-pressed={on} onClick={g}>{t}</button>
  const deal = (d: 'rent' | 'sale') => go({ ...f, deal: d, price_min: null, price_max: null })
  const body = <>
    <div className="sbw cap"><h1>{list.items ? flats(list.total) : 'Ищем...'}</h1><label className="sort"><IconArrowsSort size={19} /><select value={sort} onChange={(e) => go(f, e.target.value)} aria-label="Сортировка">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label></div>
    {wide && <div className="under"><Chosen f={f} apply={(x) => go(x)} /><button className="linkb" onClick={save}><IconBellPlus size={20} />Сохранить поиск</button></div>}
    {list.err && !list.items ? <Failed retry={list.retry} />
      : list.items?.length === 0 ? <Empty icon={IconHomeSearch} title="Ничего не нашлось" text="Уберите часть условий или поднимите цену."><button className="btn drk" onClick={() => go(emptyFilters(f.deal))}>Сбросить фильтры</button></Empty>
        : <EndlessGrid f={list} on={wide ? on : null} onOver={wide ? setOver : undefined} />}
  </>
  if (wide) return (
    <main className="srch">
      <div className="side"><Find key="d" f={f} go={go} focus={!!sp.get('focus')} /><FilterSide value={f} apply={(x) => go(x)} /></div>
      <section aria-label="Объявления">{body}</section>
      <div className="smap"><Suspense fallback={null}><MapView f={f} picked={on} hover={over} onPick={choose} onZones={([polygon = [], ...zones]) => go({ ...f, polygon, zones })} /></Suspense>{pick && <Picked p={pick} on={on} onClose={() => choose(null)} onShow={(c) => setOn(c.id)} />}</div>
    </main>
  )
  return (
    <main className="srch-p">
      <div className="bar"><Find key="p" f={f} go={go} onFilters={() => setSheet(true)} focus={!!sp.get('focus')} />
        <div className="hs quick"><Q t="Аренда" on={f.deal === 'rent'} go={() => deal('rent')} /><Q t="Продажа" on={f.deal === 'sale'} go={() => deal('sale')} /><Q t="Только проверенные" on={!!f.direct} go={() => go({ ...f, direct: !f.direct })} /><button type="button" className="chip" onClick={save}><IconBellPlus size={18} />Сохранить поиск</button></div></div>
      <div className="p">{body}</div>
      <div className="tomap"><button className="btn drk" onClick={() => nav(`/map?${key}`)}><IconMap2 size={21} />Карта</button></div>
      <FilterSheet open={sheet} onClose={() => setSheet(false)} value={f} apply={(x) => go(x)} />
    </main>
  )
}

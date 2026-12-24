import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { IconAdjustmentsHorizontal, IconBellPlus, IconClock, IconMap2, IconSearch, IconX } from '@tabler/icons-react'
import { api, emptyFilters, filterCount, fromQuery, toQuery, type Card, type Filters } from '../api'
import { FilterSheet, Seg } from '../Filters'
import { errText, num, plural, readLS, writeLS } from '../lib'
import { useStore } from '../store'
import { Empty, Failed, FlatCard, FlatSkeleton, useTitle } from '../ui'

const SORTS = [['best', 'Сначала лучшие'], ['new', 'Сначала новые'], ['price_asc', 'Дешевле'], ['price_desc', 'Дороже'], ['price_m2', 'Цена за м²']]

export default function Search() {
  useTitle('Поиск')
  const nav = useNavigate()
  const { need, toast } = useStore()
  const [sp, setSp] = useSearchParams()
  const { f, sort } = useMemo(() => fromQuery(sp), [sp])
  const key = toQuery(f, sort)
  const [items, setItems] = useState<Card[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [err, setErr] = useState(false)
  const [more, setMore] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [text, setText] = useState(f.q || '')
  const [focus, setFocus] = useState(false)
  const [hist, setHist] = useState(() => readLS<string[]>('kvart_hist', []))
  const input = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)

  const go = (n: Filters, s = sort) => { setSp(new URLSearchParams(toQuery(n, s)), { replace: true }); writeLS('kvart_last', toQuery({ ...n, q: '' }, s)) }
  const submit = (q: string) => {
    q = q.trim()
    setText(q); input.current?.blur(); setFocus(false)
    if (q) { const h = [q, ...hist.filter((x) => x !== q)].slice(0, 8); setHist(h); writeLS('kvart_hist', h) }
    go({ ...f, q })
  }
  useEffect(() => { if (sp.get('focus')) { input.current?.focus() } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = sp.get('saved')
    if (id) api('/api/searches').then((r) => { const s = r.items.find((x: any) => String(x.id) === id); if (s) go({ ...emptyFilters(), ...s.filters }, 'new') }).catch(() => {})
  }, [sp.get('saved')]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = (p: number, signal?: AbortSignal) => api<{ items: Card[]; total: number }>('/api/search', { body: { filters: f, sort, page: p, limit: 24 }, signal })
  useEffect(() => {
    const ac = new AbortController()
    setItems(null); setErr(false); setPage(1); setText(f.q || '')
    load(1, ac.signal).then((r) => { setItems(r.items); setTotal(r.total) }).catch((e) => e.name !== 'AbortError' && setErr(true))
    return () => ac.abort()
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!end.current || !items || items.length >= total) return
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || more) return
      setMore(true)
      const was = key
      load(page + 1).then((r) => { if (was === key) { setItems((x) => [...(x || []), ...r.items.filter((c) => !x?.some((y) => y.id === c.id))]); setPage(page + 1) } })
        .catch((e) => toast(errText(e))).finally(() => setMore(false))
    }, { rootMargin: '600px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [items, total, more, page, key]) // eslint-disable-line react-hooks/exhaustive-deps

  const n = filterCount(f)
  const save = () => need(() => api('/api/searches', { body: { filters: f } }).then(() => toast('Поиск сохранён. Сообщим о новых квартирах')).catch((e) => toast(e.message === 'limit' ? 'Можно сохранить до 20 поисков' : errText(e))))
  return (
    <main className="page">
      <form className="find" onSubmit={(e) => { e.preventDefault(); submit(text) }} role="search">
        <label className="searchbar real"><IconSearch size={20} />
          <input ref={input} value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} placeholder="Район, улица или метраж" enterKeyHint="search" aria-label="Поиск" />
          {text && <button type="button" aria-label="Очистить" onClick={() => submit('')}><IconX size={18} /></button>}
        </label>
        <button type="button" className={`round lg ${n ? 'on' : ''}`} onClick={() => setSheet(true)} aria-label={`Фильтры${n ? `: ${n}` : ''}`}><IconAdjustmentsHorizontal size={22} />{n > 0 && <i>{n}</i>}</button>
        {focus && !text && hist.length > 0 && <div className="hist">{hist.map((h) => <button type="button" key={h} onMouseDown={(e) => { e.preventDefault(); submit(h) }}><IconClock size={18} />{h}</button>)}</div>}
      </form>
      <div className="tools">
        <Seg value={f.deal} set={(d) => go({ ...f, deal: d as any, price_min: null, price_max: null })} items={[['rent', 'Аренда'], ['sale', 'Продажа']]} />
        <button className="chip" onClick={() => nav(`/map?${key}`)}><IconMap2 size={18} />Карта</button>
        <button className="chip" onClick={save}><IconBellPlus size={18} />Сохранить поиск</button>
      </div>
      <div className="sec"><h1 className="cnt">{items ? `${num(total)} ${plural(total, 'объявление', 'объявления', 'объявлений')}` : 'Ищем...'}</h1>
        <select value={sort} onChange={(e) => go(f, e.target.value)} aria-label="Сортировка">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      {err ? <Failed retry={() => setSp(new URLSearchParams(key + '&t=' + Date.now()), { replace: true })} />
        : items?.length === 0 ? (
          <Empty art="h_zh" title="Ничего не нашлось" text="Попробуйте убрать часть условий или поискать в соседнем районе."><button className="btn peach" onClick={() => go(emptyFilters(f.deal))}>Сбросить фильтры</button></Empty>
        ) : <div className="grid">{items ? items.map((c, i) => <FlatCard key={c.id} c={c} i={i} />) : Array.from({ length: 8 }, (_, i) => <FlatSkeleton key={i} />)}{more && [0, 1].map((i) => <FlatSkeleton key={'m' + i} />)}</div>}
      <div ref={end} />
      <FilterSheet open={sheet} onClose={() => setSheet(false)} value={f} apply={(x) => go(x)} />
    </main>
  )
}

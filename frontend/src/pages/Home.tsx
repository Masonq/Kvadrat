import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigationType } from 'react-router-dom'
import { IconArrowRight, IconChevronRight, IconMap2 } from '@tabler/icons-react'
import { api, toQuery, type Card } from '../api'
import { calm, isWide, useWide, viewed } from '../device'
import { useEndless } from '../feed'
import { meta, Seg } from '../Filters'
import { AskForm, Deals, Hero, toFilters, type Ask } from '../Hero'
import { lang } from '../i18n'
import { CAT_ICONS, CAT_TINT } from '../icons'
import { InstallCard } from '../Install'
import { CATS, PICS, district, flats, readLS, writeLS } from '../lib'
import { useStore } from '../store'
import { Empty, Failed, FlatCard, FlatSkeleton, Photo, useLoad, useTitle } from '../ui'
import { ARTICLE_ICONS } from './Info'

const CityMap = lazy(() => import('../CityMap'))
const AREAS: [string, string][] = [['Stari grad', 'Калемегдан, Дорчол и пешеходный центр'], ['Vračar', 'Храм Святого Саввы, кафе и тихие улицы'], ['Savski venac', 'Набережная Савы и новые башни'], ['Novi Beograd', 'Широкие проспекты, парки и бизнес-центры'], ['Zemun', 'Старые улочки у Дуная и башня Гардош'], ['Zvezdara', 'Лес, обсерватория и спокойные кварталы']]

let signals: { viewed: number[]; liked: number[] } | null = null
// what was typed and found stays while the tab lives: «back» from a flat must not lose it
let kept: Ask = { deal: readLS<string>('kvart_deal', 'rent') === 'sale' ? 'sale' : 'rent', q: '', max: '', rooms: '', area: '' }
const found = new Map<string, { items: Card[]; total: number; at: number }>()

export default function Home() {
  useTitle('')
  const { favs } = useStore()
  const wide = useWide(), type = useNavigationType()
  const [a, setA] = useState(kept)
  const set = (p: Partial<Ask>) => setA((x) => { kept = { ...x, ...p }; if (p.deal) writeLS('kvart_deal', p.deal); return kept })
  const f = useMemo(() => toFilters(a), [a]), key = toQuery(f)
  const [d, setD] = useState(() => found.get(key) || null)
  const [old, setOld] = useState(false)      // the list on the screen answers the previous question
  const [err, setErr] = useState(false)
  const [n, retry] = useState(0)
  const [on, setOn] = useState<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const k = found.get(key)
    setErr(false); setOn(null)
    if (k && Date.now() - k.at < 600000) { setD(k); setOld(false); return }
    const ac = new AbortController()
    setOld(true)
    const t = setTimeout(() => api<{ items: Card[]; total: number }>('/api/search', { body: { filters: f, sort: 'best', limit: 12 }, signal: ac.signal })
      .then((r) => { const x = { items: r.items, total: r.total, at: Date.now() }; found.set(key, x); setD(x); setOld(false) }).catch((e) => e.name !== 'AbortError' && setErr(true)), d ? 300 : 0)
    return () => { clearTimeout(t); ac.abort() }
  }, [key, n]) // eslint-disable-line react-hooks/exhaustive-deps
  // the first screen always shows flats for rent with photos, whatever is typed below
  const { d: top } = useLoad(async () => tops || (tops = (await api<{ items: Card[] }>('/api/search', { body: { filters: { deal: 'rent', with_photo: true }, sort: 'best', limit: 24 } })).items), [])
  const { d: m } = useLoad(() => meta(), [])
  const areas = useMemo(() => Object.entries((m?.counts?.beograd?.[a.deal] || {}) as Record<string, number>).filter(([k]) => k).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k]) => k), [m, a.deal])
  const go = () => list.current?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' })
  const items = d?.items.slice(0, wide ? 10 : 4)
  return (
    <main className="home">
      <Hero cards={top?.filter((c) => c.photos.length)} toList={go} form={<AskForm a={a} set={set} n={d && !old ? d.total : null} go={go} />} />

      <div id="list" ref={list} className="w lead"><h2>{a.deal === 'rent' ? 'Снять квартиру' : 'Купить квартиру'}</h2>{wide && <Deals v={a.deal} set={(deal) => set({ deal, area: '', max: '' })} />}</div>
      <nav className="tiles hs" aria-label="Разделы">
        <Link to="/search?deal=rent"><i><Photo src={top?.[0]?.photos[0]} area="Vračar" /></i>Снять||жильё</Link>
        <Sale />
        {CATS.map((c) => { const I = CAT_ICONS[c.id]; return <Link key={c.id} to={`/services/${c.id}`}><i style={{ background: CAT_TINT[c.id] }}><I size={28} stroke={1.5} /></i>{c.name}</Link> })}
      </nav>

      <div className="split"><section aria-label="Объявления">
        <div className="kchips hs" role="group" aria-label="Районы"><button type="button" aria-pressed={!a.area} onClick={() => set({ area: '' })}>Весь Белград</button>{areas.map((x) => <button type="button" key={x} aria-pressed={a.area === x} onClick={() => set({ area: x })}>{district(x)}</button>)}</div>
        <div className="sbw cap"><h3>{d ? flats(d.total) : 'Ищем...'}{a.area && `, ${district(a.area)}`}</h3>{wide ? <Link className="more" to={`/search?${key}`}>С фильтрами<IconArrowRight size={19} /></Link> : <Link className="more" to={`/map?${key}`}><IconMap2 size={20} />На карте</Link>}</div>
        {err ? <Failed retry={() => retry(n + 1)} /> : items?.length === 0 ? <div className="none"><h3>Ничего не нашлось</h3><p className="mut">Поднимите цену или уберите часть условий.</p><button className="btn drk sm" onClick={() => set({ q: '', max: '', rooms: '', area: '' })}>Сбросить условия</button></div>
          : <div className={`lst ${old ? 'old' : ''}`}>{items ? items.map((c) => <FlatCard key={c.id} c={c} when on={wide && on === c.id} onOver={wide ? (x) => x && setOn(x.id) : undefined} />) : [0, 1, 2, 3].map((i) => <FlatSkeleton key={i} />)}</div>}
        {!!items?.length && <Link to={`/search?${key}`} className="btn sec all">Все квартиры и фильтры<IconArrowRight size={19} /></Link>}
      </section>{wide && <Suspense fallback={<div className="mapw" />}><CityMap items={items || []} on={on} setOn={setOn} /></Suspense>}</div>

      <InstallCard />
      <Feed liked={favs} type={type} />

      <section className="sect w"><h2>Районы Белграда</h2>
        <div className="dst hs">{AREAS.map(([x, t]) => <Link key={x} to={`/search?deal=${a.deal}&d=${encodeURIComponent(x)}`}><span><img src={`/art/${PICS[x]}.webp`} alt="" loading="lazy" draggable={false} /></span><h3>{district(x)}</h3><small>{t}</small></Link>)}</div></section>

      <Know />

      <section className="give"><div><h2>Сдаёте или продаёте квартиру?</h2><p>Разместите объявление бесплатно. Проверим его и покажем на карте города.</p><Link to="/post" className="btn wh">Разместить объявление</Link></div><img src="/art/night.webp" alt="" loading="lazy" draggable={false} /></section>
    </main>
  )
}
let tops: Card[] | null = null
let sale: Card | null = null
function Sale() {
  const { d } = useLoad(async () => sale || (sale = (await api<{ items: Card[] }>('/api/search', { body: { filters: { deal: 'sale', with_photo: true }, sort: 'best', limit: 1 } })).items[0] || null), [])
  return <Link to="/search?deal=sale"><i><Photo src={d?.photos[0]} area="Savski venac" /></i>Купить</Link>
}

/** The personal feed grows by a tap: under it there are still districts, articles and the footer. */
function Feed({ liked, type }: { liked: Set<number>; type: string }) {
  const [deal, setDeal] = useState(() => readLS('kvart_feed', 'all'))
  // what the person likes is read once per visit to the page: the order must not jump while scrolling
  const [me] = useState(() => (type === 'POP' && signals ? signals : (signals = { viewed: viewed(), liked: [...liked].reverse() })))
  const l = useEndless(`feed:${deal}:${me.viewed.join()}:${me.liked.join()}`, (page, signal) => api('/api/feed', { body: { deal, page, limit: isWide() ? 12 : 6, ...me }, signal }), true, true)
  if (l.items && !l.items.length && deal === 'all') return null
  return (
    <section className="sect w feed"><div className="sech"><h2>Лента</h2><Seg value={deal} set={(v) => { setDeal(v); writeLS('kvart_feed', v) }} items={[['all', 'Для вас'], ['rent', 'Аренда'], ['sale', 'Продажа']]} /></div>
      {l.err && !l.items ? <Failed retry={l.retry} /> : l.items?.length === 0 ? <Empty title="Здесь пока пусто" text="Объявления скоро появятся." /> : <div className="g4">{l.items ? l.items.map((c) => <FlatCard key={c.id} c={c} when />) : [0, 1, 2, 3].map((i) => <FlatSkeleton key={i} />)}</div>}
      {l.items && l.more && <button className="btn sec all" aria-busy={l.busy} disabled={l.busy} onClick={l.retry}>{l.busy ? <i className="spin" /> : l.err ? 'Попробовать снова' : 'Показать ещё'}</button>}
    </section>
  )
}

function Know() {
  const { d } = useLoad<{ items: { slug: string; title: string }[] }>(() => api(`/api/articles?lang=${lang}`), [])
  if (!d?.items.length) return null
  return (
    <section className="sect w know"><div><h2>Полезно знать</h2><p className="mut">Коротко о том, что понадобится в первый месяц в Белграде.</p></div>
      <div className="ls">{d.items.map((x) => { const I = ARTICLE_ICONS(x.slug); return <Link key={x.slug} to={`/articles/${x.slug}`}><I size={24} stroke={1.5} /><span>{x.title}</span><IconChevronRight size={20} /></Link> })}</div></section>
  )
}

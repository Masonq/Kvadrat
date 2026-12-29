import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigationType } from 'react-router-dom'
import { IconArrowDown, IconArrowRight, IconChevronRight, IconMap2 } from '@tabler/icons-react'
import { api, toQuery, type Card } from '../api'
import { AskForm, toFilters, type Ask } from '../Ask'
import { calm, useWide } from '../device'
import { meta } from '../Filters'
import { lang } from '../i18n'
import { CAT_ICONS } from '../icons'
import { InstallCard } from '../Install'
import { CATS, district, flats, line, num, per, price, spot } from '../lib'
import { useStore } from '../store'
import { Failed, FlatCard, FlatSkeleton, Heart, Photo, useLoad, useTitle } from '../ui'
import { ARTICLE_ICONS } from './Info'
import { Feed, useAsk } from './HomeParts'

const CityMap = lazy(() => import('../CityMap'))
interface Found { total: number; big: string | null; top: Card[]; items: Card[]; at: number }
const found = new Map<string, Found>()
const WIPE = { q: '', max: '', rooms: '', area: '' }

/** The home page: the search and five flats on the first screen, then the list, on a desktop with the map. Nothing on it follows the scroll. */
export default function Home() {
  useTitle('')
  const { favs } = useStore()
  const wide = useWide(), type = useNavigationType()
  const [a, set] = useAsk()
  const f = useMemo(() => toFilters(a), [a]), key = toQuery(f)
  const [d, setD] = useState(() => found.get(key) || null)
  const [old, setOld] = useState(false)      // what is on the screen answers the previous question
  const [err, setErr] = useState(false)
  const [n, retry] = useState(0)
  useEffect(() => {
    const k = found.get(key)
    setErr(false)
    if (k && Date.now() - k.at < 600000) { setD(k); setOld(false); return }
    const ac = new AbortController()
    setOld(true)
    const t = setTimeout(() => api<Omit<Found, 'at'>>('/api/home', { body: { filters: f }, signal: ac.signal })
      .then((r) => { const x = { ...r, at: Date.now() }; found.set(key, x); setD(x); setOld(false) }).catch((e) => e.name !== 'AbortError' && setErr(true)), d ? 300 : 0)
    return () => { clearTimeout(t); ac.abort() }
  }, [key, n]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => document.getElementById('list')?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' })
  const again = () => retry(n + 1)
  return (
    <main className="home">
      <First d={d} err={err} old={old} go={go} wipe={() => set(WIPE)} again={again}><AskForm a={a} set={set} n={d && !old ? d.total : null} go={go} /></First>
      <List d={d} err={err} old={old} a={a} set={set} query={key} again={again} />
      {!wide && <InstallCard />}
      <Feed liked={favs} type={type} />

      <section className="sect w"><div className="sech"><h2 className="hb">{wide ? 'Мастера для дома' : 'Мастера'}</h2><Link className="more" to="/services/request">Оставить заявку{wide && <IconArrowRight size={19} />}</Link></div>
        <div className="svc">{CATS.map((c) => { const I = CAT_ICONS[c.id]; return <Link key={c.id} to={`/services/${c.id}`}><I size={wide ? 32 : 25} stroke={1.5} /><span>{c.name}</span>{wide && <IconArrowRight size={22} />}</Link> })}</div></section>
      <Areas deal={a.deal} />
      <Know wide={wide} />
      <section className="give"><div><h2 className="hb">Сдаёте или продаёте квартиру?</h2><Link to="/post" className="btn wh">Разместить объявление</Link></div>{wide && <img src="/art/kitchen.webp" alt="" loading="lazy" decoding="async" draggable={false} />}</section>
    </main>
  )
}

function First({ d, err, old, go, wipe, again, children }: { d: Found | null; err: boolean; old: boolean; go: () => void; wipe: () => void; again: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null), wide = useWide()
  // the header and the phone menu are dark over the dark top and light below it; the browser itself tells about the change, nobody listens to the scroll
  useLayoutEffect(() => {
    const c = document.body.classList, tag = document.querySelector('meta[name=theme-color]'), el = box.current!
    const head = (x: boolean) => { c.toggle('dk-h', x); tag?.setAttribute('content', x ? '#0D1418' : '#FFFFFF') }, menu = (x: boolean) => c.toggle('dk-t', x)
    let high = 0, l: IntersectionObserver[] = []
    const watch = () => {
      if (innerHeight === high) return
      high = innerHeight; l.forEach((o) => o.disconnect())
      const line = innerWidth < 900 ? 57 : 73, low = Math.max(0, high - 50), end = el.getBoundingClientRect().bottom
      head(end > line); menu(end > low)
      l = ([[line, head], [low, menu]] as const).map(([y, f]) => { const o = new IntersectionObserver(([e]) => f(e.isIntersecting), { rootMargin: `-${y}px 0px 0px 0px` }); o.observe(el); return o })
    }
    watch(); addEventListener('resize', watch)
    return () => { removeEventListener('resize', watch); l.forEach((o) => o.disconnect()); head(false); menu(false) }
  }, [])
  const l = d ? (d.top.length ? d.top : d.items.slice(0, 5)) : null
  // a long price and «All N» do not fit in one line of the last tile: the button goes up, to the heart
  const end = l?.[l.length - 1], long = end ? (price(end.price) + per(end.deal) + `Все ${num(d!.total)}`).length : 0
  return (
    <section className="hro" ref={box} aria-label="Поиск квартиры"><h1 className="vh">Квартиры и&nbsp;мастера в&nbsp;Белграде</h1>
      {children}
      {err && (old || !d) ? <div className="hro-c"><div className="hc no"><b>Нет связи</b><button type="button" className="btn wh" onClick={again}>Попробовать снова</button></div></div>
        : l && !l.length ? <div className="hro-c"><div className="hc no"><b>Ничего не нашлось</b><button type="button" className="btn wh" onClick={wipe}>Сбросить условия</button></div></div>
          : <div className={`hro-c n${l ? l.length : 5}`} aria-busy={old}>
            {l ? l.map((c, i) => (
              <article key={c.id} className="hc"><Link to={`/l/${c.id}`} aria-label={`${price(c.price)}, ${line(c)}, ${spot(c)}`}><Photo src={(!i && d!.big) || c.photos[0]} area={c.district} eager />
                <span className="b"><b>{price(c.price)}{c.price != null && <small> {per(c.deal)}</small>}</b></span></Link>{c.top && <span className="promo">Реклама</span>}<Heart id={c.id} /></article>
            )) : [0, 1, 2, 3, 4].map((i) => <div key={i} className="hc" />)}
            {wide && d && d.total > 5 && <button type="button" className={`alln ${long > 22 ? 'up' : long > 17 ? 'upm' : ''}`} onClick={go}>{`Все ${num(d.total)}`}<IconArrowDown size={19} /></button>}
          </div>}
    </section>
  )
}

function List({ d, err, old, a, set, query, again }: { d: Found | null; err: boolean; old: boolean; a: Ask; set: (p: Partial<Ask>) => void; query: string; again: () => void }) {
  const wide = useWide()
  const [on, setOn] = useState<number | null>(null)
  const { d: m } = useLoad(() => meta(), [])
  const areas = useMemo(() => Object.entries((m?.counts?.beograd?.[a.deal] || {}) as Record<string, number>).filter(([k]) => k).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k]) => k), [m, a.deal])
  const cut = !!d && d.total > 6
  // first the flats that are not on the first screen
  const items = useMemo(() => { if (!d) return null; const up = new Set(d.top.map((c) => c.id)); return [...d.items].sort((x, y) => Number(up.has(x.id)) - Number(up.has(y.id))).slice(0, 6) }, [d])
  const pins = useMemo(() => (d ? [...new Map([...d.top, ...d.items].map((c) => [c.id, c])).values()] : []), [d])
  useEffect(() => setOn(null), [query])
  return (
    <div id="list" className="split"><section aria-label="Объявления">
      <div className="kchips hs" role="group" aria-label="Районы"><button type="button" aria-pressed={!a.area} onClick={() => set({ area: '' })}>Весь Белград</button>{areas.map((x) => <button type="button" key={x} aria-pressed={a.area === x} onClick={() => set({ area: x })}>{district(x)}</button>)}</div>
      <div className="sbw cap"><h2>{d ? flats(d.total) : 'Ищем...'}{a.area && `, ${district(a.area)}`}</h2>{wide ? <Link className="more" to={`/search?${query}`}>С фильтрами<IconArrowRight size={19} /></Link> : <Link className="more" to={`/map?${query}`}><IconMap2 size={20} />На карте</Link>}</div>
      {err && (old || !d) ? <Failed retry={again} /> : items?.length === 0 ? <div className="none"><h3>Ничего не нашлось</h3><p className="mut">Поднимите цену или уберите часть условий.</p></div>
        : <div className={`lst ${old ? 'old' : ''} ${cut || !items ? 'cut' : ''}`}>{items ? items.map((c) => <FlatCard key={c.id} c={c} when on={wide && on === c.id} onOver={wide ? (x) => x && setOn(x.id) : undefined} />) : [0, 1, 2, 3, 4, 5].map((i) => <FlatSkeleton key={i} />)}</div>}
      {cut && !err && <Link to={`/search?${query}`} className="btn drk all">{`Все ${flats(d.total)}`}</Link>}
    </section>{wide && <Suspense fallback={<div className="mapw" />}><CityMap items={pins} on={on} setOn={setOn} /></Suspense>}</div>
  )
}

const prices = new Map<string, { district: string; n: number; from: number }[]>()
function Areas({ deal }: { deal: string }) {
  const { d } = useLoad(async () => { if (!prices.has(deal)) prices.set(deal, (await api(`/api/home/areas?deal=${deal}`)).items); return prices.get(deal)! }, [deal])
  if (!d?.length) return null
  return (
    <section className="sect w"><div className="sech"><h2 className="hb">Районы Белграда</h2></div>
      <div className="ars">{d.map((x) => <Link key={x.district} to={`/search?deal=${deal}&d=${encodeURIComponent(x.district)}`}><span className="nm">{district(x.district)}</span><span className="pc"><b>{`от ${price(x.from)}`}</b>{flats(x.n)}</span></Link>)}</div></section>
  )
}

function Know({ wide }: { wide: boolean }) {
  const { d } = useLoad<{ items: { slug: string; title: string }[] }>(() => api(`/api/articles?lang=${lang}`), [])
  if (!d?.items.length) return null
  return (
    <section className="sect w know"><div><h2 className="hb">Полезно знать</h2></div>
      <div className="ls">{d.items.map((x) => { const I = ARTICLE_ICONS(x.slug); return <Link key={x.slug} to={`/articles/${x.slug}`}><I size={24} stroke={1.5} /><span>{x.title}</span>{wide ? <IconArrowRight size={20} /> : <IconChevronRight size={20} />}</Link> })}</div></section>
  )
}

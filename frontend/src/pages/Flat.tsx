import { edgeOf, learn, useEdge } from '../edge'
import { draft, keep, known, lead } from '../peek'
import { EASE } from '../Sheet'
import { useLock } from '../lock'
import { Memo } from '../Memo'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconArrowLeft, IconArrowRight, IconArrowsMaximize, IconBrandTelegram, IconChevronLeft, IconCircleCheck, IconExternalLink, IconFlag, IconFlame, IconHomeOff, IconLanguage, IconMapPin, IconMessage, IconPackage, IconPencil, IconPhone, IconPhoto, IconRoute, IconShare2, IconSofa, IconTrendingDown, IconX } from '@tabler/icons-react'
import { api, ApiError, emptyFilters, type Bench, type Detail } from '../api'
import { useBack, useOver } from '../back'
import { hit, markViewed, useWide } from '../device'
import { Gallery } from '../Gallery'
import { AMEN_ICONS } from '../icons'
import { lang } from '../i18n'
import { ago, cityName, comma, district, errText, near, num, per, perM2, plural, price, roomsName, size, sum, walk } from '../lib'
import { useStore } from '../store'
import { Sheet } from '../Sheet'
import { Btn, Empty, Failed, FlatCard, Heart, Photo, useLoad, useTitle } from '../ui'

const MapView = lazy(() => import('../MapView').then((m) => ({ default: m.MapView })))
const REASONS = [['scam', 'Похоже на обман'], ['gone', 'Уже сдано или продано'], ['price', 'Другая цена'], ['photos', 'Чужие или неверные фото'], ['agent', 'Агент выдаёт себя за хозяина'], ['other', 'Другое']]
const HEAT: Record<string, string> = { centralno: 'Центральное', gas: 'Газовое', struja: 'Электрическое', ta: 'Накопительная печь', klima: 'Кондиционер', podno: 'Тёплый пол' }


const FAIR: Record<string, [string, string] | undefined> = {
  low: ['Спросите, почему дешевле', 'Иногда дело в состоянии или шуме, а иногда это просто удача.'], high: ['Можно поторговаться', 'Возможно, дело в ремонте или виде.'],
  odd: ['Слишком дёшево', 'Причина может быть в состоянии дома или ошибке в цене, но так же выглядит и обман. Не переводите деньги до просмотра.'],
}
/** Where the price stands among the similar flats of the district. */
function Fair({ b, p }: { b: Bench; p: number }) {
  useStore()
  const memo = FAIR[b.verdict]
  const a = Math.min(b.low, p) * 0.88, z = Math.max(b.high, p) * 1.08, at = (v: number) => ((v - a) / (z - a)) * 100, pc = Math.abs(b.delta), close = at(b.high) - at(b.low) < 34
  return (
    <div className={`fair is-${b.verdict}`}>
      <b>{b.verdict === 'ok' ? 'Обычная цена для района' : b.verdict === 'odd' ? 'Намного дешевле обычного' : b.verdict === 'low' ? `На ${pc}% дешевле обычного` : `На ${pc}% дороже обычного`}</b>
      <div className="fair-l" role="img" aria-label={`Похожие квартиры стоят от ${sum(b.low)} до ${sum(b.high)}, эта ${sum(p)}`}><i style={{ left: `${at(b.low)}%`, right: `${100 - at(b.high)}%` }} /><em style={{ left: `${at(p)}%` }} /></div>
      <div className={`fair-n ${close ? 'close' : ''}`}><span className={at(b.low) < 16 ? 'beg' : ''} style={{ left: `${at(b.low)}%` }}>{sum(b.low)}</span><span className={at(b.high) > 84 ? 'end' : ''} style={{ left: `${at(b.high)}%` }}>{sum(b.high)}</span></div>
      <small>Сравнили с похожими по площади: {num(b.n)}{'\u00a0'}{plural(b.n, 'объявление', 'объявления', 'объявлений')}</small>
      {memo && <Memo t={memo[0]} x={memo[1]} />}
    </div>
  )
}

export default function Flat() {
  const { id } = useParams()
  const nav = useNavigate()
  const wide = useWide()
  const { back } = useBack()
  const { need, toast } = useStore()
  const { d: got, setD, err, reload } = useLoad(() => api<Detail>(`/api/listings/${id}?lang=${lang}`), [id])
  const n = Number(id), full0 = useMemo(() => { if (got) keep(got); return got && lead(got) }, [got])
  // the card that was tapped, or the page as it was a moment ago, until the answer comes. An answer may be about another number: a double leads to its main flat
  const old = useMemo(() => known(n) || draft(n), [n]), asked = useRef<[number, Detail | null]>([n, null])
  if (asked.current[0] !== n) asked.current = [n, got]      // `got` is still the previous flat
  const d = full0 && got !== asked.current[1] ? full0 : old, half = !!d?.half
  learn(d?.edges)
  const [map, setMap] = useState(false)
  const [report, setReport] = useState(false)
  const [busy, setBusy] = useState('')
  const [full, setFull] = useState(false)
  const [orig, setOrig] = useState(false)
  const [tel, setTel] = useState(false)
  useTitle(d ? roomsName(d.rooms) : '')
  // a foreign description is translated by itself; the original is one tap away
  useEffect(() => { if (got && d && String(d.id) === id && d.can_translate && !d.translation && d.description) translate(d, true) }, [got?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setFull(false); setOrig(false); setTel(false)
    api(`/api/listings/${id}/track`, { body: { kind: 'view', src: 'direct' } }).catch(() => {})
    hit('view', Number(id)); markViewed(Number(id))
  }, [id])
  async function translate(x: Detail, quiet = false) {
    setBusy('tr')
    try { const t = await api(`/api/listings/${x.id}/translate?lang=${lang}`, { method: 'POST' }); setD((y) => (y && y.id === x.id ? { ...y, translation: t } : y)) } catch { if (!quiet) toast('Перевод сейчас недоступен. Попробуйте позже') } finally { setBusy('') }
  }
  if (err && (!d || half || (err as ApiError).status === 404)) return <main className="page">{(err as ApiError).status === 404 ? <Empty icon={IconHomeOff} title="Объявление не найдено" text="Возможно, его уже сняли с публикации."><button className="btn drk" onClick={() => nav('/search')}>К поиску</button></Empty> : <Failed retry={reload} />}</main>
  if (!d) return <main className="flat"><div className="w only-w"><div className="gal sk" /></div><div className="hero sk only-p" /><div className="sheet-p only-p"><Lines /></div><div className="w only-w"><Lines /></div></main>

  const tr = d.translation?.description, desc = (!orig && tr) || d.description
  const called = () => hit('contact', d.id)
  const chat = () => need(async () => {
    setBusy('chat'); called()
    try { nav(`/chats/${(await api('/api/chats', { body: { topic: 'listing', id: d.id } })).id}`) } catch (e) { toast(errText(e)) } finally { setBusy('') }
  })
  const share = async () => {
    const u = `${location.origin}/l/${d.id}?src=share`
    try { if (navigator.share) await navigator.share({ title: roomsName(d.rooms), url: u }); else { await navigator.clipboard.writeText(u); toast('Ссылка скопирована') } } catch { /* closed */ }
  }
  const phone = d.contacts?.phone, tg = d.contacts?.telegram
  const reveal = () => { setTel(true); called(); api(`/api/listings/${d.id}/contact`, { method: 'POST' }).catch(() => {}) }
  const site = d.source_name?.includes('.') ? d.source_name : { '4zida': '4zida.rs', cityexpert: 'cityexpert.rs' }[d.source]
  // the ways to reach the owner, the best one first
  const ways = (d.mine ? [(c: string) => <button key="e" className={`btn ${c}`} onClick={() => nav(`/post/${d.id}`)}><IconPencil size={20} />Редактировать объявление</button>] : [
    phone && ((c: string) => (tel ? <a key="p" className={`btn ${c}`} href={`tel:${phone.replace(/[^\d+]/g, '')}`}><IconPhone size={20} />{phone}</a> : <button key="p" className={`btn ${c}`} onClick={reveal}><IconPhone size={20} />Показать телефон</button>)),
    d.direct && ((c: string) => <Btn key="c" className={c} busy={busy === 'chat'} disabled={!d.active} onClick={chat}><IconMessage size={20} />Написать</Btn>),
    tg && ((c: string) => <a key="t" className={`btn ${c}`} href={`https://t.me/${tg}`} target="_blank" rel="noreferrer" onClick={called}><IconBrandTelegram size={20} />Telegram</a>),
    !d.direct && ((c: string) => <a key="s" className={`btn ${c}`} href={d.url} target="_blank" rel="noreferrer nofollow" onClick={called}><IconExternalLink size={20} />{d.source === 'tg' ? 'Пост в Telegram' : `Открыть на ${site || 'сайте'}`}</a>),
  ].filter(Boolean)) as ((c: string) => ReactNode)[]
  const facts = [
    d.rooms != null && [d.rooms <= 0.5 ? 'Студия' : comma(d.rooms), d.rooms <= 0.5 ? 'планировка' : 'комнаты'], d.m2 && [`${size(d.m2)} м²`, 'площадь'],
    d.floor != null && [d.floor <= 0 ? 'Нижний' : d.total_floors ? `${d.floor} из ${d.total_floors}` : String(d.floor), 'этаж'], d.deposit && [sum(d.deposit), 'залог'], d.price_m2 && d.deal !== 'daily' && [perM2(d.price_m2), 'за м²'],
  ].filter(Boolean) as [string, string][]
  const heat = d.heating ? HEAT[d.heating.toLowerCase()] : ''
  const am = ([[d.terrace, 'Балкон', AMEN_ICONS.terrace], [d.elevator, 'Лифт', AMEN_ICONS.elevator], [d.parking, 'Парковка', AMEN_ICONS.parking], [d.ac, 'Кондиционер', AMEN_ICONS.ac], [d.pets, 'Можно с питомцем', AMEN_ICONS.pets],
    [d.furnished === 'yes', 'С мебелью', IconSofa], [d.furnished === 'semi', 'Мебель частично', IconSofa], [d.furnished === 'no', 'Без мебели', IconPackage], [!!d.heating, heat ? `Отопление: ${heat.toLowerCase()}` : 'Отопление', IconFlame]] as [unknown, string, typeof IconSofa][]).filter((x) => x[0])
  const addr = d.placed ? d.address : null, where = [addr, near(d) || district(d.district), cityName(d.city)].filter(Boolean).join(', ')
  const foot = walk(d)
  const money = <><div className="sum-p"><b>{price(d.price)}</b>{d.deal !== 'sale' && d.price != null && <span>{per(d.deal)}</span>}</div>
    {!!d.price_drop && <p className="drop"><IconTrendingDown size={19} />Цена снизилась на {sum(d.price_drop)}</p>}{!d.active && <p className="off-l">Снято с публикации</p>}</>
  const seal = d.direct ? <div className="seal ok"><IconCircleCheck size={22} stroke={1.6} /><span><b>Проверено модератором</b>Обновлено {ago(d.posted_at)}</span></div>
    : <div className="seal"><IconExternalLink size={22} stroke={1.6} /><span><b>{d.source === 'tg' ? 'Объявление из Telegram' : site ? `Объявление с ${site}` : 'Объявление с другого сайта'}</b>Обновлено {ago(d.posted_at)}</span></div>
  const beware = <Memo to="/articles/safe-rent" t="Не платите до просмотра" x="Как снять квартиру и не потерять деньги" />
  const about = desc && <section className="about"><Text t={desc} cut={!full} />
    {desc.length > 420 && <button className="linkb" onClick={() => setFull(!full)}>{full ? 'Свернуть' : 'Читать полностью'}</button>}
    {tr ? <button className="linkb" onClick={() => setOrig(!orig)}><IconLanguage size={20} />{orig ? 'Показать перевод' : 'Показать оригинал'}</button>
      : d.can_translate && (busy === 'tr' ? <p className="soft trl"><i className="spin" />Переводим описание...</p> : <button className="linkb" onClick={() => translate(d)}><IconLanguage size={20} />Перевести на русский</button>)}</section>
  const perks = am.length > 0 && <section><h2>Удобства</h2><div className="am">{am.map(([, t, I]) => <div key={t}><I size={24} stroke={1.5} />{t}</div>)}</div></section>
  const single = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng, exact: d.geo_exact, district: d.placed ? null : d.district, price: d.price } : null
  const places = single && <section className="where"><h2>Где находится</h2><p className="mut">{foot.length ? `Пешком: ${foot.map((x) => `${x.name} ${x.min} мин`).join(', ')}` : d.geo_exact ? where : d.placed ? 'Точный дом не указан' : 'Указан только район'}</p>
    <div className="minimap"><Suspense fallback={null}><MapView f={{ ...emptyFilters(), city: d.city }} still={!wide} single={single} /></Suspense><button className="btn wh sm" onClick={() => setMap(true)}><IconArrowsMaximize size={19} />Открыть карту</button></div></section>
  const more = `/search?deal=${d.deal === 'sale' ? 'sale' : 'rent'}${d.city !== 'beograd' ? `&city=${d.city}` : ''}${d.district ? `&d=${encodeURIComponent(d.district)}` : ''}`
  const sim = d.similar.length > 0 && <section className="sim"><div className="sech w"><h2>{wide ? 'Похожие квартиры' : 'Похожие'}</h2><Link className="more" to={more}>{wide ? 'Смотреть все' : 'Все'}<IconArrowRight size={19} /></Link></div><div className="sim-r hs">{d.similar.slice(0, wide ? 4 : 8).map((c) => <FlatCard key={c.id} c={c} />)}</div></section>
  const ttl = `${roomsName(d.rooms)}${d.m2 ? `, ${size(d.m2)} м²` : ''}`
  return (
    <main className="flat">
      {wide ? <div className="w">
        <div className="fl-top"><button className="lnk" onClick={() => back('/search')}><IconArrowLeft size={20} />К результатам</button><div><Heart id={d.id} className="btn sec sm">{(on) => (on ? 'В избранном' : 'В избранное')}</Heart><button className="btn sec sm" onClick={share}><IconShare2 size={20} />Поделиться</button><button className="ib tt" aria-label="Пожаловаться" data-tip="Пожаловаться" onClick={() => setReport(true)}><IconFlag size={21} stroke={1.6} /></button></div></div>
        <Mosaic d={d} />
        <div className="cols"><div className="main">
          <section><h1>{ttl}</h1><p className="mut adr"><IconMapPin size={20} stroke={1.6} />{where}</p>{facts.length > 0 && <div className="fc">{facts.map(([b, t]) => <div key={t}><b>{b}</b><span>{t}</span></div>)}</div>}{about}</section>
          {half && <Lines />}{perks}{places}
        </div><div className="side"><aside className="box">{money}{d.bench && d.price != null && <Fair b={d.bench} p={d.price} />}{half ? <i className="btn sk" /> : <div className="ways">{ways.map((w, i) => w(i ? 'sec' : 'pri'))}</div>}{!half && seal}</aside>{!half && beware}</div></div>
      </div> : <>
        <Swipe d={d} onShare={share} />
        <div className="sheet-p">
          <section className="p">{money}<h1>{ttl}</h1><p className="mut adr"><IconMapPin size={18} stroke={1.6} />{where}</p>{facts.length > 0 && <div className="fc">{[...facts, ...(d.furnished === 'yes' && facts.length % 3 ? [['Есть', 'мебель'] as [string, string]] : [])].map(([b, t]) => <div key={t}><b>{b}</b><span>{t}</span></div>)}</div>}{d.bench && d.price != null && <Fair b={d.bench} p={d.price} />}</section>
          {half ? <Lines /> : <div className="p come">{about}{seal}</div>}{perks && <div className="p">{perks}</div>}{places && <div className="p">{places}</div>}
          {!half && <div className="p">{ways.length > 2 && <div className="ways">{ways.slice(2).map((w) => w('sec'))}</div>}{beware}<button className="lnk mut" onClick={() => setReport(true)}><IconFlag size={19} />Пожаловаться на объявление</button></div>}
        </div>
      </>}
      {sim}
      {!wide && <div className="dockb">{half ? <i className="btn sk" /> : <>{ways.length > 1 && ways[1]('sec')}{ways[0]('pri')}</>}</div>}
      <AnimatePresence>{map && single && <FullMap d={d} single={single} onClose={() => setMap(false)} />}</AnimatePresence>
      <Report open={report} onClose={() => setReport(false)} id={d.id} />
    </main>
  )
}

const Lines = () => <div className="p lines" aria-hidden><i className="sk ln w40" /><i className="sk ln" /><i className="sk ln" /><i className="sk ln w60" /></div>

/** «• » is a list item, an empty line is a new paragraph (the server prepares the text). */
function Text({ t, cut }: { t: string; cut: boolean }) {
  const blocks: { li: boolean; l: string[] }[] = []
  for (const x of t.split('\n')) {
    const li = /^[•\-–]\s/.test(x), last = blocks.at(-1)
    if (!x.trim()) { if (last?.l.length) blocks.push({ li: false, l: [] }); continue }
    const v = li ? x.replace(/^[•\-–]\s+/, '') : x
    if (last && last.li === li && (li || last.l.length)) last.l.push(v); else blocks.push({ li, l: [v] })
  }
  return <div className={`desc ${cut && t.length > 420 ? 'cut' : ''}`}>{blocks.filter((b) => b.l.length).map((b, i) => (b.li ? <ul key={i}>{b.l.map((x, n) => <li key={n}>{x}</li>)}</ul> : <p key={i}>{b.l.join('\n')}</p>))}</div>
}

/** Desktop: one big photo and four small ones; with fewer photos the grid has no empty places. */
function Mosaic({ d }: { d: Detail }) {
  const [at, setAt] = useState(-1)
  const box = useRef<HTMLDivElement>(null)
  const l = d.photos, n = Math.min(5, l.length)
  if (!n) return <section className="gal n1 empty-g"><Photo area={d.district} /></section>
  return (
    <section className={`gal n${n}`} aria-label="Фото" ref={box}>
      {l.slice(0, n).map((u, i) => <button key={u} type="button" aria-label={`Открыть фото ${i + 1}`} onClick={() => setAt(i)}><Photo src={u} eager={i === 0} /></button>)}
      {l.length > 1 && <button type="button" className="btn wh sm all" onClick={() => setAt(0)}><IconPhoto size={19} />Все фото: {l.length}</button>}
      {at >= 0 && <Gallery photos={l} start={at} over={() => [...box.current!.querySelectorAll<HTMLElement>(':scope>.all')]} thumb={(i) => box.current?.children[i]?.querySelector('img') || null} onClose={() => setAt(-1)} />}
    </section>
  )
}

/** Phone: the photos are swiped across the whole width. Apart from the page: a swipe redraws only them. */
function Swipe({ d, onShare }: { d: Detail; onShare: () => void }) {
  const { back } = useBack()
  const [i, setI] = useState(0)
  const [gal, setGal] = useState(false)      // the colour round the page is black
  const [show, setShow] = useState(false)
  const hero = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  useEffect(() => { setI(0); track.current?.scrollTo(0, 0) }, [d.id])
  const l = d.photos, all = Math.max(l.length, d.photo_count || 0)
  useEdge(d.id, l, i, gal)
  return (
    <section className="hero" aria-label="Фото" ref={hero}>
      <div className="hs" ref={track} onScroll={(e) => { const n = Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth); if (n !== i) setI(n) }}>
        {l.length ? l.map((u, n) => <button key={u} style={{ background: edgeOf(u) }} onClick={() => { setShow(true); setGal(true) }} aria-label={`Открыть фото ${n + 1}`}>{Math.abs(n - i) < 3 && <Photo src={u} eager={n === 0} />}</button>) : <Photo area={d.district} />}</div>
      <div className="hero-t"><button className="rb" aria-label="Назад" onClick={() => back('/search')}><IconChevronLeft size={24} /></button><button className="rb" aria-label="Поделиться" onClick={onShare}><IconShare2 size={21} /></button><Heart id={d.id} className="rb" /></div>
      {l.length > 1 && <span className="hero-n">{i + 1} из {all}</span>}
      {show && <Gallery photos={l} start={i} over={() => hero.current ? [...hero.current.querySelectorAll<HTMLElement>(':scope>.hero-t,:scope>.hero-n')] : []} lap={() => hero.current?.nextElementSibling as HTMLElement} onLeave={() => setGal(false)} onMove={(n) => { setI(n); track.current?.scrollTo({ left: n * track.current.clientWidth, behavior: 'instant' }) }} thumb={(n) => track.current?.children[n]?.querySelector('img') || null} onClose={() => { setShow(false); setGal(false) }} />}
    </section>
  )
}

function FullMap({ d, single, onClose }: { d: Detail; single: { lat: number; lng: number; exact: boolean; district: string | null; price: number | null }; onClose: () => void }) {
  useOver(true, onClose)
  useLock(true)
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <motion.div className="fullmap" role="dialog" aria-modal aria-label="Карта" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={{ duration: 0.34, ease: EASE }}>
      <Suspense fallback={null}><MapView f={{ ...emptyFilters(), city: d.city }} single={single} wheel /></Suspense>
      <button className="mapb fullmap-x" onClick={onClose} aria-label="Закрыть карту"><IconX size={24} /></button>
      <div className="fullmap-b"><span><b>{(d.placed && d.address) || district(d.district) || cityName(d.city)}</b><small>{d.geo_exact ? [d.address && district(d.district), cityName(d.city)].filter(Boolean).join(', ') : d.placed ? 'Точный дом не указан' : 'Указан только район'}</small></span>
        {d.placed && <a className="btn pri" href={`https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}`} target="_blank" rel="noreferrer"><IconRoute size={22} />Маршрут</a>}</div>
    </motion.div>, document.body)
}

function Report({ open, onClose, id }: { open: boolean; onClose: () => void; id: number }) {
  const { toast } = useStore()
  const [r, setR] = useState('')
  const [t, setT] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try { await api(`/api/listings/${id}/report`, { body: { reason: r, text: t } }); toast('Спасибо! Мы проверим объявление'); onClose() } catch (e) { toast(errText(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Что не так?" foot={<Btn onClick={send} busy={busy} disabled={!r}>Отправить жалобу</Btn>}>
      <div className="checks">{REASONS.map(([v, l]) => <button key={v} role="radio" aria-checked={r === v} onClick={() => setR(v)}><i className="rd">{r === v && <b />}</i>{l}</button>)}</div>
      <textarea value={t} onChange={(e) => setT(e.target.value)} maxLength={600} placeholder="Подробности, если хотите" aria-label="Подробности" rows={3} />
    </Sheet>
  )
}

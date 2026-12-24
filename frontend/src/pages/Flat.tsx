import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconAlertTriangle, IconArrowsMaximize, IconChevronDown, IconScale, IconTrendingDown, IconTrendingUp, IconBrandTelegram, IconRoute, IconX, IconChevronLeft, IconDots, IconExternalLink, IconFlag, IconHeart, IconLanguage, IconMessageCircleFilled, IconPhoneFilled, IconPhoto, IconShare2 } from '@tabler/icons-react'
import { api, ApiError, emptyFilters, type Bench, type Detail } from '../api'
import { useBack, useOver } from '../back'
import { hit, markViewed } from '../device'
import { Gallery } from '../Gallery'
import { lang } from '../i18n'
import { ago, cityName, comma, num, district, errText, near, per, perM2, plural, price, roomsName, sum, size } from '../lib'
import { MapView } from '../MapView'
import { useStore } from '../store'
import { Art, Btn, Empty, Failed, FlatCard, Heart, Photo, Sheet, useLoad, useTitle } from '../ui'

const REASONS = [['scam', 'Похоже на обман'], ['gone', 'Уже сдано или продано'], ['price', 'Другая цена'], ['photos', 'Чужие или неверные фото'], ['agent', 'Агент выдаёт себя за хозяина'], ['other', 'Другое']]
const HEAT: Record<string, string> = { centralno: 'Центральное', gas: 'Газовое', struja: 'Электрическое', ta: 'Накопительная печь', klima: 'Кондиционер', podno: 'Тёплый пол' }

type Note = { t: string; x: string; c: string; i: ReactNode }
/** Only pictures in an even grid; a tap tells what the picture means and why it matters. */
function Perks({ items }: { items: Note[] }) {
  const [on, setOn] = useState(-1)
  const p = items[on]
  return <><h2>Удобства</h2>
    <div className="perks">{items.map((a, i) => <button key={a.t} className={`${a.c} ${i === on ? 'on' : ''}`} aria-label={a.t} aria-expanded={i === on} title={a.t} onClick={() => setOn(i === on ? -1 : i)}>{a.i}</button>)}</div>
    <div aria-live="polite" className="perk-l">{p && <motion.p key={p.t} className="perk-x" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}><b>{p.t}</b>{p.x}</motion.p>}</div></>
}

const FAIR = {
  ok: { c: 'mint', i: <IconScale size={20} />, x: 'Большая половина похожих квартир стоит примерно столько же.' },
  low: { c: 'mint', i: <IconTrendingDown size={20} />, x: 'Дешевле, чем похожие квартиры. Спросите, почему: иногда дело в состоянии или шуме, а иногда это просто удача.' },
  high: { c: 'sand', i: <IconTrendingUp size={20} />, x: 'Дороже, чем похожие квартиры. Возможно, дело в ремонте или виде. Можно попробовать договориться.' },
  odd: { c: 'coralb', i: <IconAlertTriangle size={20} />, x: 'Почти вдвое дешевле похожих квартир. Причина может быть в состоянии дома или ошибке в цене, но так же выглядит и обман. Не переводите деньги до просмотра.' },
}
/** One line under the price; a tap shows the range it was compared with. */
function Fair({ b, p, where }: { b: Bench; p: number; where: string }) {
  useStore()
  const [on, setOn] = useState(false)
  const f = FAIR[b.verdict], a = Math.min(b.low, p) * 0.85, z = Math.max(b.high, p) * 1.1, at = (v: number) => `${((v - a) / (z - a)) * 100}%`
  const pc = Math.abs(b.delta)
  return (
    <div className={`fair ${f.c}`}>
      <button aria-expanded={on} onClick={() => setOn(!on)}>{f.i}<b>{b.verdict === 'ok' ? 'Обычная цена для района' : b.verdict === 'odd' ? 'Намного дешевле обычного' : b.verdict === 'low' ? `На ${pc}% дешевле обычного` : `На ${pc}% дороже обычного`}</b><IconChevronDown size={20} className={on ? 'up' : ''} /></button>
      {on && <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
        <div className="fair-l" role="img" aria-label={`Похожие квартиры стоят от ${sum(b.low)} до ${sum(b.high)}, эта ${sum(p)}`}><i style={{ left: at(b.low), right: `calc(100% - ${at(b.high)})` }} /><em style={{ left: at(p) }} /></div>
        <p><b>Обычно {sum(b.low)} – {sum(b.high)}</b>{f.x}</p>
        <small>Сравнили с похожими по площади: {where}, {num(b.n)} {plural(b.n, 'объявление', 'объявления', 'объявлений')}</small>
      </motion.div>}
    </div>
  )
}

export default function Flat() {
  const { id } = useParams()
  const nav = useNavigate()
  const { need, toast } = useStore()
  const { d, setD, err, reload } = useLoad(() => api<Detail>(`/api/listings/${id}?lang=${lang}`), [id])
  const [map, setMap] = useState(false)
  const [menu, setMenu] = useState(false)
  const [report, setReport] = useState(false)
  const [busy, setBusy] = useState('')
  const [full, setFull] = useState(false)
  const [orig, setOrig] = useState(false)
  useTitle(d ? roomsName(d.rooms) : '')
  // a foreign description is translated by itself; the original is one tap away
  useEffect(() => { if (d && String(d.id) === id && d.can_translate && !d.translation && d.description) translate(d, true) }, [d?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setFull(false); setOrig(false)
    api(`/api/listings/${id}/track`, { body: { kind: 'view', src: 'direct' } }).catch(() => {})
    hit('view', Number(id)); markViewed(Number(id))
  }, [id])
  async function translate(x: Detail, quiet = false) {
    setBusy('tr')
    try { const t = await api(`/api/listings/${x.id}/translate?lang=${lang}`, { method: 'POST' }); setD((y) => (y && y.id === x.id ? { ...y, translation: t } : y)) } catch { if (!quiet) toast('Перевод сейчас недоступен. Попробуйте позже') } finally { setBusy('') }
  }
  if (err) return <main className="page">{(err as ApiError).status === 404 ? <Empty art="h_zh" title="Объявление не найдено" text="Возможно, его уже сняли с публикации."><button className="btn peach" onClick={() => nav('/search')}>К поиску</button></Empty> : <Failed retry={reload} />}</main>
  if (!d || String(d.id) !== id && !d.id) return <main className="page flatp"><div className="hero sk" /><div className="pad"><i className="sk ln" /><i className="sk ln w60" /><i className="sk ln w40" /></div></main>

  const tr = d.translation?.description
  const desc = (!orig && tr) || d.description
  const called = () => hit('contact', d.id)
  const chat = () => need(async () => {
    setBusy('chat'); called()
    try { nav(`/chats/${(await api('/api/chats', { body: { topic: 'listing', id: d.id } })).id}`) } catch (e) { toast(errText(e)) } finally { setBusy('') }
  })
  const share = async () => {
    setMenu(false)
    const u = `${location.origin}/l/${d.id}?src=share`
    try { if (navigator.share) await navigator.share({ title: roomsName(d.rooms), url: u }); else { await navigator.clipboard.writeText(u); toast('Ссылка скопирована') } } catch { /* closed */ }
  }
  const tel = d.contacts?.phone?.replace(/[^\d+]/g, '')
  const heat = d.heating ? HEAT[d.heating.toLowerCase()] : ''
  const am = [
    d.terrace && { t: 'Балкон', i: <Art n="p_balc" />, c: 'peach', x: 'Есть балкон или терраса: можно сушить вещи и пить кофе на воздухе.' },
    d.elevator && { t: 'Лифт', i: <Art n="p_lift" />, c: 'mint', x: 'В доме есть лифт. Удобно с коляской, чемоданами и покупками.' },
    d.parking && { t: 'Парковка', i: <Art n="p_car" />, c: 'sand', x: 'Есть место для машины. Уточните, входит ли оно в цену.' },
    d.ac && { t: 'Кондиционер', i: <Art n="p_ac" />, c: 'mint', x: 'Летом в Белграде бывает очень жарко, с ним намного легче.' },
    d.pets && { t: 'Можно с питомцем', i: <Art n="p_dog" />, c: 'lilac', x: 'Хозяин не против животных. Заранее скажите, какой у вас питомец.' },
    d.furnished === 'yes' && { t: 'С мебелью', i: <Art n="p_sofa" />, c: 'sand', x: 'Мебель уже есть. Спросите, что именно останется в квартире.' },
    d.furnished === 'no' && { t: 'Без мебели', i: <Art n="p_boxes" />, c: 'sand', x: 'Квартира пустая, мебель понадобится своя.' },
    d.heating && { t: `Отопление${heat ? `: ${heat.toLowerCase()}` : ''}`, i: <Art n="p_heat" />, c: 'peach', x: 'Спросите хозяина, сколько выходит в месяц зимой: сумма сильно зависит от вида отопления.' },
    d.floor != null && { t: `${d.floor <= 0 ? 'Нижний этаж' : `${d.floor} этаж`}${d.total_floors ? ` из ${d.total_floors}` : ''}`, i: <><Art n="p_stairs" /><em>{`${Math.max(0, d.floor)}${d.total_floors ? `/${d.total_floors}` : ''}`}</em></>, c: 'lilac', x: d.floor <= 0 ? 'Квартира на уровне земли. По-сербски это «приземље», нулевой этаж.' : 'В Сербии этажи считают с нулевого: сербский первый этаж это наш второй. Если это важно, уточните у хозяина.' },
  ].filter(Boolean) as Note[]
  return (
    <main className="page flatp">
      <Photos d={d} onMenu={() => setMenu(true)} />
      <div className="flat-b">
        <p className="dream">{d.active ? 'Квартира вашей мечты' : 'Уже снято с публикации'} {d.active && <Art n="f_leaf" w={16} className="sway" />}</p>
        <h1 className="clamp2">{roomsName(d.rooms)}</h1>
        <div className="ttl"><p className="big"><b>{price(d.price)}</b>{d.deal !== 'sale' && d.price != null && <span>{per(d.deal)}</span>}{d.price_m2 && d.deal !== 'daily' && <small>{perM2(d.price_m2)} за м²</small>}</p><button className="share" aria-label="Поделиться" onClick={share}><IconShare2 size={20} /><span>Поделиться</span></button></div>
        {d.price_drop && <p className="drop">Цена снизилась на {sum(d.price_drop)}</p>}
        {!!d.deposit && <p className="dep">Залог {sum(d.deposit)}</p>}
        {d.bench && <Fair key={`f${d.id}`} b={d.bench} p={d.price!} where={district(d.district)} />}
        <div className="facts">
          {d.rooms != null && <div><Art n="f_key" /><span>Комнат<b>{d.rooms <= 0.5 ? 'Студия' : comma(d.rooms)}</b></span></div>}
          {d.m2 && <div><Art n="f_home" /><span>Площадь<b>{size(d.m2)} м²</b></span></div>}
          <div><Art n="f_pin" /><span>Район<b>{near(d) || cityName(d.city)}</b></span></div>
        </div>
        {am.length > 0 && <Perks key={d.id} items={am} />}
        <div className="contact">
          <h2>Связаться <IconHeart size={18} className="coral beat" /></h2>
          {d.mine ? <button className="btn mint wide" onClick={() => nav(`/post/${d.id}`)}>Редактировать объявление</button>
            : <>
              {(tel || d.contacts?.telegram || d.direct) && <div className="two">
                {tel && <a className="btn peach call" href={`tel:${tel}`} onClick={() => { called(); api(`/api/listings/${d.id}/contact`, { method: 'POST' }).catch(() => {}) }}><IconPhoneFilled size={26} /><span>Позвонить<small>{d.contacts!.phone}</small></span></a>}
                {d.contacts?.telegram && !(tel && d.direct) && <a className={`btn ${tel ? 'mint' : 'peach'} call`} href={`https://t.me/${d.contacts.telegram}`} target="_blank" rel="noreferrer" onClick={called}><IconBrandTelegram size={26} /><span>Telegram<small>@{d.contacts.telegram}</small></span></a>}
                {d.direct && <Btn className="mint call" busy={busy === 'chat'} onClick={chat} disabled={!d.active}><IconMessageCircleFilled size={26} /><span>Написать<small>в чате</small></span></Btn>}
              </div>}
              {!d.direct && <a className={tel || d.contacts?.telegram ? 'src' : 'btn mint wide'} href={d.url} target="_blank" rel="noreferrer nofollow" onClick={called}><IconExternalLink size={tel || d.contacts?.telegram ? 18 : 22} />{d.source === 'tg' ? 'Открыть пост в Telegram' : `Открыть на ${d.source_name && d.source_name.includes('.') ? d.source_name : { '4zida': '4zida.rs', cityexpert: 'cityexpert.rs' }[d.source] || 'сайте'}`}</a>}
            </>}
          <p className="seal">{d.direct ? <><Art n="f_ok" w={24} />Объявление проверено модератором</> : <><Art n="f_key" w={24} />Собрано с другого сайта. Посмотрите квартиру до оплаты</>}</p>
        </div>
        {desc && <><h2>Описание</h2><Text t={desc} cut={!full} />
          {desc.length > 320 && <button className="linkb" onClick={() => setFull(!full)}>{full ? 'Свернуть' : 'Читать полностью'}</button>}
          {tr ? <button className="linkb trl" onClick={() => setOrig(!orig)}><IconLanguage size={19} />{orig ? 'Показать перевод' : 'Показать оригинал'}</button>
            : d.can_translate && (busy === 'tr' ? <p className="soft trl"><i className="spin" />Переводим описание...</p> : <Btn className="soft" onClick={() => translate(d)}><IconLanguage size={20} />Перевести на русский</Btn>)}</>}
        {d.lat != null && d.lng != null && <><h2>На карте</h2><button className="minimap" onClick={() => setMap(true)} aria-label="Открыть карту">
          <MapView f={{ ...emptyFilters(), city: d.city }} still single={{ lat: d.lat, lng: d.lng, exact: d.geo_exact, district: d.placed ? null : d.district }} /><span className="minimap-t"><b>{(d.placed && d.address) || district(d.district) || cityName(d.city)}</b><small>{d.geo_exact ? [d.address && district(d.district), cityName(d.city)].filter(Boolean).join(', ') : d.placed ? 'Дом не указан, показана улица' : 'Адрес не указан, показан район'}</small></span><i><IconArrowsMaximize size={20} /></i></button></>}
        <p className="soft">Обновлено {ago(d.posted_at)}{d.owner?.name ? ` · ${d.owner.agency || d.owner.name}` : ''}</p>
      </div>
      {d.similar.length > 0 && <section className="sim"><div className="sec"><h2>Похожие квартиры</h2></div><div className="row">{d.similar.map((c, n) => <FlatCard key={c.id} c={c} i={n} />)}</div></section>}
      <AnimatePresence>{map && d.lat != null && <FullMap d={d} onClose={() => setMap(false)} />}</AnimatePresence>
      <Sheet open={menu} onClose={() => setMenu(false)} title="Объявление">
        <button className="li" onClick={share}><IconShare2 size={22} />Поделиться</button>
        <button className="li" onClick={() => { setMenu(false); setReport(true) }}><IconFlag size={22} />Пожаловаться</button>
      </Sheet>
      <Report open={report} onClose={() => setReport(false)} id={d.id} />
    </main>
  )
}

/** «• » is a list item, an empty line is a new paragraph (the server prepares the text). */
function Text({ t, cut }: { t: string; cut: boolean }) {
  const blocks: { li: boolean; l: string[] }[] = []
  for (const x of t.split('\n')) {
    const li = /^[•\-–]\s/.test(x), last = blocks.at(-1)
    if (!x.trim()) { if (last?.l.length) blocks.push({ li: false, l: [] }); continue }
    const v = li ? x.replace(/^[•\-–]\s+/, '') : x
    if (last && last.li === li && (li || last.l.length)) last.l.push(v); else blocks.push({ li, l: [v] })
  }
  return <div className={`desc ${cut && t.length > 320 ? 'cut' : ''}`}>{blocks.filter((b) => b.l.length).map((b, i) => (b.li ? <ul key={i}>{b.l.map((x, n) => <li key={n}>{x}</li>)}</ul> : <p key={i}>{b.l.join('\n')}</p>))}</div>
}

// apart from the page: a swipe redraws the photos only
function Photos({ d, onMenu }: { d: Detail; onMenu: () => void }) {
  const { back } = useBack()
  const [i, setI] = useState(0)
  const [gal, setGal] = useState(false)
  const track = useRef<HTMLDivElement>(null)
  useEffect(() => { setI(0); track.current?.scrollTo(0, 0) }, [d.id])
  const ph = d.photos
  const show = (n: number, smooth = true) => { setI(n); track.current?.scrollTo({ left: n * track.current.clientWidth, behavior: smooth ? 'smooth' : 'instant' }) }
  const dots = Math.min(ph.length, 5), first = Math.max(0, Math.min(i - 2, ph.length - dots))
  return (
      <div className="flat-a">
        <div className="hero">
          <div className="hero-t" ref={track} onScroll={(e) => { const n = Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth); if (n !== i) setI(n) }}>
            {ph.length ? ph.map((p, n) => <button key={p} onClick={() => setGal(true)} aria-label={`Открыть фото ${n + 1}`}>{Math.abs(n - i) < 3 ? <Photo src={p} eager={n === 0} /> : null}</button>) : <Photo />}
          </div>
          <button className="round hero-b" aria-label="Назад" onClick={() => back('/search')}><IconChevronLeft size={26} /></button>
          <button className="round hero-m" aria-label="Ещё" onClick={onMenu}><IconDots size={22} /></button>
          <Heart id={d.id} className="hero-h" />
          {ph.length > 1 && <div className="dots">{Array.from({ length: dots }, (_, n) => <i key={n} className={first + n === i ? 'on' : ''} />)}{first + dots < ph.length && <b>…</b>}</div>}
        </div>
        {ph.length > 1 && <div className="thumbs">
          {ph.slice(0, 4).map((p, n) => <button key={p} className={n === i ? 'on' : ''} onClick={() => show(n)} aria-label={`Фото ${n + 1}`}><Photo src={p} /></button>)}
          {ph.length > 4 && <button className="more" onClick={() => { setGal(true) }}><Art n="f_plus" />+{ph.length - 4} фото</button>}
        </div>}
        {ph.length > 1 && <button className="allph" onClick={() => setGal(true)}><IconPhoto size={18} />Смотреть все фото</button>}
        {gal && <Gallery photos={ph} start={i} onMove={(n) => show(n, false)} thumb={(n) => track.current?.children[n]?.querySelector('img') || null} onClose={() => setGal(false)} />}
      </div>
  )
}

function FullMap({ d, onClose }: { d: Detail; onClose: () => void }) {
  useOver(true, onClose)
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k); document.body.classList.add('lock')
    return () => { removeEventListener('keydown', k); document.body.classList.remove('lock') }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <motion.div className="fullmap" role="dialog" aria-modal aria-label="Карта" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={{ duration: 0.22 }}>
      <MapView f={{ ...emptyFilters(), city: d.city }} single={{ lat: d.lat!, lng: d.lng!, exact: d.geo_exact, district: d.placed ? null : d.district }} />
      <button className="mapb fullmap-x" onClick={onClose} aria-label="Закрыть карту"><IconX size={24} /></button>
      <div className="fullmap-b"><span><b>{(d.placed && d.address) || district(d.district) || cityName(d.city)}</b><small>{d.geo_exact ? [d.address && district(d.district), cityName(d.city)].filter(Boolean).join(', ') : d.placed ? 'Дом не указан, показана улица' : 'Адрес не указан, показан район'}</small></span>
        {d.placed && <a className="btn peach" href={`https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}`} target="_blank" rel="noreferrer"><IconRoute size={22} />Маршрут</a>}</div>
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

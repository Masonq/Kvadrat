import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconAlertTriangle, IconArrowBackUp, IconBan, IconCheck, IconChecks, IconChevronRight, IconClock, IconDotsVertical, IconMessage, IconPhoto, IconSend, IconTool, IconX } from '@tabler/icons-react'
import { api, ApiError, upload, type Card } from '../api'
import { leave } from '../back'
import { useWide } from '../device'
import { Gallery } from '../Gallery'
import { locale } from '../i18n'
import { dayName, errText, line, per, price, readLS, spot, time, writeLS } from '../lib'
import { useStore } from '../store'
import { Avatar, Empty, Failed, Photo, Sheet, Top, useLoad, useTitle } from '../ui'

const today = (iso: string) => { const d = Math.round((+new Date(new Date().toDateString()) - +new Date(new Date(iso).toDateString())) / 864e5); return d === 0 ? time(iso) : d === 1 ? 'Вчера' : new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) }

/** The list, the conversation and the flat it is about: side by side on a desktop, one after another on a phone. */
export function Chats() {
  const { id } = useParams()
  const wide = useWide()
  const { badges } = useStore()
  const [info, setInfo] = useState<Info | null>(null)
  useTitle(id ? '' : 'Сообщения')
  useEffect(() => setInfo(null), [id])
  const { d, err, reload } = useLoad<{ items: any[] }>(() => (id && !wide ? Promise.resolve({ items: [] }) : api('/api/chats')), [badges.chats, id && !wide ? 'one' : 'all', wide ? id : ''])
  if (id && !wide) return <Chat key={id} id={id} />
  const rows = err && !d ? <Failed retry={reload} /> : !d ? [0, 1, 2].map((i) => <div key={i} className="ci"><i className="sk cir" /><span><i className="sk ln w60" /><i className="sk ln" /></span></div>)
    : !d.items.length ? <Empty icon={IconMessage} title="Пока тихо" text="Напишите хозяину квартиры или мастеру, и переписка появится здесь."><Link className="btn drk" to="/search">Найти квартиру</Link></Empty>
      : d.items.map((c) => (
        <Link key={c.id} to={`/chats/${c.id}`} replace={!!id} className={`ci ${String(c.id) === id ? 'on' : ''}`}>
          {c.photo ? <Photo src={c.photo} /> : <Avatar src={c.with.avatar} name={c.with.name} size={wide ? 54 : 60} />}
          <span><span className="sbw"><b>{c.with.name}</b><time>{today(c.at)}</time></span><small className="el">{c.title}</small><span className={`sbw ${c.unread > 0 && String(c.id) !== id ? 'new' : ''}`}><em className="el">{c.text}</em>{c.unread > 0 && String(c.id) !== id && <i role="img" aria-label={`Новых: ${c.unread}`} />}</span></span>
        </Link>))
  if (!wide) return <main className="page chats"><Top title="Сообщения" /><div>{rows}</div>{!!d?.items.length && <Beware />}</main>
  const l = info?.listing
  return (
    <main className="cht">
      <section aria-label="Переписки"><h1>Сообщения</h1>{rows}</section>
      {id ? <Chat key={id} id={id} wide onInfo={setInfo} /> : <section className="cht-0"><IconMessage size={40} stroke={1.3} /><p className="mut">{d?.items.length ? 'Выберите переписку слева' : 'Здесь появится переписка'}</p></section>}
      <aside aria-label="О квартире">{l && <><Link to={`/l/${l.id}`}><Photo src={l.photos[0]} area={l.district} /><span className="pr">{price(l.price)}<small> {per(l.deal)}</small></span><span>{line(l)}</span><span className="mut">{spot(l)}</span>{!l.active && <span className="off-l">Снято с публикации</span>}</Link><Link className="btn sec sm" to={`/l/${l.id}`}>Открыть объявление</Link></>}{id && <Beware full />}</aside>
    </main>
  )
}
const Beware = ({ full }: { full?: boolean }) => <div className="beware"><IconAlertTriangle size={22} stroke={1.6} /><span>{full && <b>Не платите до просмотра. </b>}Никому не отправляйте деньги и коды, пока не увидите квартиру.</span></div>

interface Msg { id: number; client_id: string; mine: boolean; text: string | null; photo: string | null; reply_to?: number | null; at: string; wait?: boolean; bad?: string }
interface Info { title: string; topic: string; topic_id: number; me: number; with: { name: string; avatar: string | null }; listing: (Card & { active: boolean }) | null }

function Chat({ id, wide, onInfo }: { id: string; wide?: boolean; onInfo?: (i: Info) => void }) {
  const nav = useNavigate()
  const { toast, refreshBadges } = useStore()
  const box = `kvart_out_${id}`
  const [info, setInfo] = useState<Info | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [out, setOut] = useState<Msg[]>(() => readLS(box, []))
  const [seen, setSeen] = useState(0)
  const [blocked, setBlocked] = useState<number | null>(null)
  const [err, setErr] = useState<unknown>(null)
  const [text, setText] = useState('')
  const [reply, setReply] = useState<Msg | null>(null)
  const [pic, setPic] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [up, setUp] = useState(-1)
  const list = useRef<HTMLDivElement>(null)
  const last = useRef(0)
  const outR = useRef(out)
  const flushing = useRef(false)
  useTitle(info?.with.name || 'Чат')

  const keep = useCallback((o: Msg[]) => { outR.current = o; setOut(o); writeLS(box, o) }, [box])
  const add = useCallback((m: Msg[]) => {
    if (!m.length) return
    setMsgs((x) => { const have = new Set(x.map((y) => y.id)); return [...x, ...m.filter((y) => !have.has(y.id))].sort((a, b) => a.id - b.id) })
  }, [])
  const pull = useCallback(async () => {
    const r = await api(`/api/chats/${id}?after=${last.current}`)
    if (r.title !== undefined) { setInfo(r); onInfo?.(r) }
    add(r.messages)
    if (r.messages.length) { last.current = Math.max(last.current, r.messages[r.messages.length - 1].id); refreshBadges() }
    setSeen(r.seen); setBlocked(r.blocked); setErr(null)
  }, [id, add, refreshBadges])
  const flush = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    try {
      for (const m of [...outR.current]) {
        if (m.bad) continue
        try {
          const r = await api<Msg>(`/api/chats/${id}`, { body: { client_id: m.client_id, text: m.text || '', photo: m.photo, reply_to: m.reply_to } })
          add([r]); keep(outR.current.filter((x) => x.client_id !== m.client_id))
        } catch (e) {
          if ((e as ApiError).status === 0) { toast('Сообщение не отправлено. Оно будет доставлено при появлении сети'); break }
          if ((e as ApiError).status === 429) break
          keep(outR.current.map((x) => (x.client_id === m.client_id ? { ...x, bad: errText(e) } : x)))
        }
      }
    } finally { flushing.current = false }
  }, [id, add, keep, toast])
  useEffect(() => {
    last.current = 0; setMsgs([]); setInfo(null)
    pull().catch(setErr)
    const i = setInterval(() => { if (document.visibilityState === 'visible') { pull().catch(() => {}); if (outR.current.some((m) => !m.bad) && navigator.onLine) flush() } }, 3500)
    window.addEventListener('online', flush)
    flush()
    return () => { clearInterval(i); window.removeEventListener('online', flush) }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const all = [...msgs, ...out]
  useEffect(() => { list.current?.scrollTo({ top: 1e9 }) }, [all.length])
  // the keyboard makes the window lower: the last message stays in sight
  useEffect(() => { const f = () => list.current?.scrollTo({ top: 1e9 }), v = window.visualViewport; v?.addEventListener('resize', f); return () => v?.removeEventListener('resize', f) }, [])

  const send = (photo: string | null = null) => {
    if (!text.trim() && !photo) return
    const m: Msg = { id: 0, client_id: crypto.randomUUID?.() || String(Math.random()).slice(2) + Date.now(), mine: true, text: photo ? null : text.trim(), photo, reply_to: reply?.id || null, at: new Date().toISOString(), wait: true }
    keep([...outR.current, m]); if (!photo) setText(''); setReply(null); flush()
  }
  const attach = async (f?: File) => {
    if (!f) return
    setUp(0)
    try { send((await upload(f, setUp)).url) } catch (e) { toast(errText(e)) } finally { setUp(-1) }
  }
  const block = async () => { setMenu(false); try { setBlocked((await api(`/api/chats/${id}/block`, { method: 'POST' })).blocked) } catch (e) { toast(errText(e)) } }
  if (err && !info) return <main className="page">{!wide && <Top title="Чат" back="/chats" />}{(err as ApiError).status === 404 ? <Empty icon={IconMessage} title="Переписка не найдена" /> : <Failed retry={() => { setErr(null); pull().catch(setErr) }} />}</main>
  const photos = msgs.filter((m) => m.photo).map((m) => m.photo!)
  let day = ''
  return (
    <main className="chat">
      {wide ? <header className="chat-h">{info && <Avatar src={info.with.avatar} name={info.with.name} size={44} />}<h2 className="el">{info?.with.name}</h2><button className="ib" aria-label="Ещё" onClick={() => setMenu(true)}><IconDotsVertical size={22} /></button></header>
        : <Top back="/chats" title={<span className="who">{info && <Avatar src={info.with.avatar} name={info.with.name} size={36} />}<span className="el">{info?.with.name}</span></span>} right={<button className="ib" aria-label="Ещё" onClick={() => setMenu(true)}><IconDotsVertical size={22} /></button>} />}
      {info && !wide && (info.listing ? (
        <Link className="chat-l" to={`/l/${info.listing.id}`}><Photo src={info.listing.photos[0]} area={info.listing.district} /><span><span><b>{price(info.listing.price)}</b> {per(info.listing.deal)}</span><small className="el">{line(info.listing)}{!info.listing.active && ' · снято'}</small></span><IconChevronRight size={20} /></Link>
      ) : <div className="chat-l"><IconTool size={24} stroke={1.6} /><span><small>{info.title}</small></span></div>)}
      <div className="msgs" ref={list} aria-live="polite">
        {!info && [0, 1, 2].map((i) => <i key={i} className={`sk bub ${i % 2 ? 'my' : ''}`} />)}
        {info && !all.length && <p className="soft center">{info.topic === 'listing' ? 'Поздоровайтесь и спросите, свободна ли квартира' : 'Поздоровайтесь и обсудите детали'}</p>}
        <AnimatePresence initial={false}>{all.map((m) => {
          const dn = dayName(m.at), sep = dn !== day
          day = dn
          const q = m.reply_to ? msgs.find((x) => x.id === m.reply_to) : null
          return <Bubble key={m.client_id + m.mine} m={m} sep={sep ? dn : ''} q={q} seen={m.id > 0 && m.id <= seen} onReply={() => !blocked && m.id && setReply(m)} onPic={() => setPic(m.photo)} onDrop={() => keep(outR.current.filter((x) => x.client_id !== m.client_id))} />
        })}</AnimatePresence>
        {!wide && info?.listing && all.length > 0 && <p className="hint-m"><b>Не платите до просмотра.</b> Никому не отправляйте деньги и коды.</p>}
      </div>
      {blocked ? <p className="closed">{blocked === info?.me ? <>Вы закрыли эту переписку. <button className="linkb" onClick={block}>Открыть снова</button></> : 'Собеседник закрыл переписку'}</p> : (
        <form className="write" onSubmit={(e) => { e.preventDefault(); send() }}>
          {reply && <div className="replying"><IconArrowBackUp size={18} /><span>{reply.text || 'Фото'}</span><button type="button" onClick={() => setReply(null)} aria-label="Не отвечать"><IconX size={18} /></button></div>}
          <label className="ib" aria-label="Отправить фото">{up >= 0 ? <i className="spin" /> : <IconPhoto size={22} />}<input type="file" accept="image/*" hidden disabled={up >= 0} onChange={(e) => { attach(e.target.files?.[0]); e.target.value = '' }} /></label>
          <textarea rows={1} value={text} placeholder="Сообщение" aria-label="Сообщение" maxLength={3000} onChange={(e) => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(130, e.target.scrollHeight) + 'px' }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover:hover)').matches) { e.preventDefault(); send() } }} />
          <button className="snd" aria-label="Отправить" disabled={!text.trim()}><IconSend size={22} stroke={1.7} /></button>
        </form>
      )}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Переписка"><button className="li" onClick={block}><IconBan size={22} />{blocked === info?.me ? 'Открыть переписку' : 'Заблокировать собеседника'}</button>
        {info?.listing && <button className="li" onClick={() => { setMenu(false); leave(() => nav(`/l/${info.listing!.id}`)) }}><IconPhoto size={22} />Открыть объявление</button>}</Sheet>
      {pic && <Gallery photos={photos.includes(pic) ? photos : [pic]} start={Math.max(0, photos.indexOf(pic))} onClose={() => setPic(null)} />}
    </main>
  )
}

function Bubble({ m, sep, q, seen, onReply, onPic, onDrop }: { m: Msg; sep: string; q?: Msg | null; seen: boolean; onReply: () => void; onPic: () => void; onDrop: () => void }) {
  const hold = useRef(0)
  return (
    <motion.div className="msg-w" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      {sep && <div className="day">{sep}</div>}
      <motion.div className={`msg ${m.mine ? 'my' : ''} ${m.photo ? 'pic' : ''}`} drag={m.id ? 'x' : false} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0, right: 0.35 }} dragSnapToOrigin
        onDragEnd={(_, i) => i.offset.x > 50 && onReply()} onPointerDown={() => { hold.current = window.setTimeout(onReply, 550) }} onPointerUp={() => clearTimeout(hold.current)} onPointerMove={() => clearTimeout(hold.current)} onPointerCancel={() => clearTimeout(hold.current)}>
        {q && <blockquote>{q.text || 'Фото'}</blockquote>}
        {m.photo && <button onClick={onPic} aria-label="Открыть фото"><img src={m.photo} alt="" /></button>}
        {m.text && <p>{m.text}</p>}
        <small>{time(m.at)}{m.mine && (m.bad ? null : m.wait ? <IconClock size={14} aria-label="Ждёт отправки" /> : seen ? <IconChecks size={15} aria-label="Прочитано" /> : <IconCheck size={15} aria-label="Отправлено" />)}</small>
      </motion.div>
      {m.bad && <p className="error msg-bad">{m.bad} <button className="linkb" onClick={onDrop}>Убрать</button></p>}
    </motion.div>
  )
}

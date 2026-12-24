import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconArrowBackUp, IconBan, IconCheck, IconChecks, IconClock, IconDots, IconPhoto, IconSend2, IconTool, IconX } from '@tabler/icons-react'
import { api, ApiError, upload, type Card } from '../api'
import { leave } from '../back'
import { Gallery } from '../Gallery'
import { ago, dayName, errText, per, price, readLS, shortTitle, time, writeLS } from '../lib'
import { useStore } from '../store'
import { Avatar, Empty, Failed, Photo, Sheet, Top, useLoad, useTitle } from '../ui'

export function Chats() {
  useTitle('Сообщения')
  const { badges } = useStore()
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api('/api/chats'), [badges.chats])
  return (
    <main className="page narrow"><Top title="Сообщения" />
      {err && !d ? <Failed retry={reload} /> : !d ? [0, 1, 2].map((i) => <div key={i} className="chatrow"><i className="sk cir" /><span><i className="sk ln w60" /><i className="sk ln" /></span></div>)
        : !d.items.length ? <Empty art="h_girl" title="Пока тихо" text="Напишите хозяину квартиры или мастеру, и переписка появится здесь."><Link className="btn peach" to="/search">Найти квартиру</Link></Empty>
          : d.items.map((c) => (
            <Link key={c.id} to={`/chats/${c.id}`} className="chatrow">
              {c.photo ? <Photo src={c.photo} /> : <Avatar src={c.with.avatar} name={c.with.name} size={56} />}
              <span><b>{c.with.name}</b><small>{c.title}</small><em>{c.text}</em></span>
              <time>{ago(c.at)}{c.unread > 0 && <i className="count">{c.unread}</i>}</time>
            </Link>
          ))}
    </main>
  )
}

interface Msg { id: number; client_id: string; mine: boolean; text: string | null; photo: string | null; reply_to?: number | null; at: string; wait?: boolean; bad?: string }
interface Info { title: string; topic: string; topic_id: number; me: number; with: { name: string; avatar: string | null }; listing: (Card & { active: boolean }) | null }

export function Chat() {
  const { id } = useParams()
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
    if (r.title !== undefined) setInfo(r)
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
  if (err && !info) return <main className="page narrow"><Top title="Чат" back="/chats" />{(err as ApiError).status === 404 ? <Empty art="h_girl" title="Переписка не найдена" /> : <Failed retry={() => { setErr(null); pull().catch(setErr) }} />}</main>
  const photos = msgs.filter((m) => m.photo).map((m) => m.photo!)
  let day = ''
  return (
    <main className="chat">
      <Top back="/chats" title={<span className="who">{info && <Avatar src={info.with.avatar} name={info.with.name} size={36} />}{info?.with.name}</span>} right={<button className="round" aria-label="Ещё" onClick={() => setMenu(true)}><IconDots size={22} /></button>} />
      {info && (info.listing ? (
        <Link className="chat-l" to={`/l/${info.listing.id}`}><Photo src={info.listing.photos[0]} /><span><b>{price(info.listing.price)}<small>{per(info.listing.deal)}</small></b><small>{shortTitle(info.listing)}{!info.listing.active && ' · снято'}</small></span></Link>
      ) : <div className="chat-l"><IconTool size={24} /><span><small>{info.title}</small></span></div>)}
      <div className="msgs" ref={list} aria-live="polite">
        {!info && [0, 1, 2].map((i) => <i key={i} className={`sk bub ${i % 2 ? 'my' : ''}`} />)}
        {info && !all.length && <p className="soft center">{info.topic === 'listing' ? 'Поздоровайтесь и спросите, свободна ли квартира' : 'Поздоровайтесь и обсудите детали'}</p>}
        <AnimatePresence initial={false}>{all.map((m) => {
          const dn = dayName(m.at), sep = dn !== day
          day = dn
          const q = m.reply_to ? msgs.find((x) => x.id === m.reply_to) : null
          return <Bubble key={m.client_id + m.mine} m={m} sep={sep ? dn : ''} q={q} seen={m.id > 0 && m.id <= seen} onReply={() => !blocked && m.id && setReply(m)} onPic={() => setPic(m.photo)} onDrop={() => keep(outR.current.filter((x) => x.client_id !== m.client_id))} />
        })}</AnimatePresence>
      </div>
      {blocked ? <p className="closed">{blocked === info?.me ? <>Вы закрыли эту переписку. <button className="linkb" onClick={block}>Открыть снова</button></> : 'Собеседник закрыл переписку'}</p> : (
        <form className="write" onSubmit={(e) => { e.preventDefault(); send() }}>
          {reply && <div className="replying"><IconArrowBackUp size={18} /><span>{reply.text || 'Фото'}</span><button type="button" onClick={() => setReply(null)} aria-label="Не отвечать"><IconX size={18} /></button></div>}
          <label className="round" aria-label="Отправить фото">{up >= 0 ? <i className="spin" /> : <IconPhoto size={22} />}<input type="file" accept="image/*" hidden disabled={up >= 0} onChange={(e) => { attach(e.target.files?.[0]); e.target.value = '' }} /></label>
          <textarea rows={1} value={text} placeholder="Сообщение" aria-label="Сообщение" maxLength={3000} onChange={(e) => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(130, e.target.scrollHeight) + 'px' }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover:hover)').matches) { e.preventDefault(); send() } }} />
          <button className="round peach" aria-label="Отправить" disabled={!text.trim()}><IconSend2 size={22} /></button>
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

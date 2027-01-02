import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { IconChevronRight, IconCircleCheck, IconMessage, IconPhone, IconPlus, IconStarFilled, IconTool, IconTrash } from '@tabler/icons-react'
import { leave, useBack } from '../back'
import { api, upload } from '../api'
import { hit, useWide } from '../device'
import { CAT_ICONS } from '../icons'
import { CATS, ago, catName, comma, errText, plural } from '../lib'
import { useStore } from '../store'
import { Cab } from './Me'
import { Sheet } from '../Sheet'
import { Avatar, Btn, Empty, Failed, Field, Top, useLoad, useTitle } from '../ui'

interface Job { text: string; area: string; when: string; cat?: string }
const jobUrl = (j: Job) => `/services/request?${new URLSearchParams(Object.entries(j).filter(([, v]) => v) as [string, string][])}`

export function Services() {
  useTitle('Услуги')
  const nav = useNavigate()
  const wide = useWide()
  const [j, setJ] = useState<Job>({ text: '', area: '', when: '' })
  return (
    <main className="serv">{!wide && <Top title="Услуги" back="/" />}
      <section className="serv-h w"><div><h1>Мастера для дома в&nbsp;Белграде</h1><p className="mut">Говорят по-русски. Анкеты проверяем, комиссию не берём.</p></div>
        <form className="box job" onSubmit={(e) => { e.preventDefault(); nav(jobUrl(j)) }}><h2>Опишите задачу, мастера ответят сами</h2>
          <label className="lb">Что нужно сделать<textarea rows={3} maxLength={1500} value={j.text} onChange={(e) => setJ({ ...j, text: e.target.value })} placeholder="Например: течёт кран на кухне" /></label>
          <label className="f">Район<input value={j.area} maxLength={120} onChange={(e) => setJ({ ...j, area: e.target.value })} placeholder="Врачар" /></label><button className="btn pri">Оставить заявку</button></form></section>
      <section className="w"><h2>Все услуги</h2><div className="sv">{CATS.map((c) => { const I = CAT_ICONS[c.id]; return <Link key={c.id} to={`/services/${c.id}`}><I size={28} stroke={1.5} /><h3>{c.name}</h3><span className="mut">{c.text}</span></Link> })}</div></section>
      <section className="w"><div className="iam"><div><h2>Вы мастер?</h2><p>Разместите анкету бесплатно, и клиенты напишут вам сами.</p></div><Link className="btn" to="/services/provider">Разместить анкету</Link></div></section>
    </main>
  )
}

/** The request beside the masters; a guest signs in first and finds the same text in the form. */
function JobForm({ cat, done }: { cat: string; done?: () => void }) {
  const nav = useNavigate()
  const { user, toast } = useStore()
  const [j, setJ] = useState<Job>({ text: '', area: '', when: '' })
  const [busy, setBusy] = useState(false)
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) { const go = () => nav(jobUrl({ ...j, cat })); if (done) { done(); leave(go) } else go(); return }
    setBusy(true)
    try { const n = (await api('/api/services/request', { body: { category: cat, text: j.text, area: j.area, when: j.when } })).masters; toast(n ? 'Заявка отправлена. Ответы придут в сообщения' : 'Заявка отправлена. Мастера увидят её, как только появятся'); setJ({ text: '', area: '', when: '' }); done?.() } catch (x) { toast(errText(x)) } finally { setBusy(false) }
  }
  const short = j.text.trim().length > 0 && j.text.trim().length < 10
  return (
    <form className="job" onSubmit={send}><p className="mut">Мастера увидят её и напишут вам сами.</p>
      <label className="lb">Что нужно сделать<textarea rows={4} maxLength={1500} value={j.text} onChange={(e) => setJ({ ...j, text: e.target.value })} placeholder="Например: течёт кран на кухне" />{short && <em className="error">Напишите чуть подробнее</em>}</label>
      <label className="f">Район<input value={j.area} maxLength={120} onChange={(e) => setJ({ ...j, area: e.target.value })} placeholder="Врачар" /></label>
      <label className="f">Когда удобно<input value={j.when} maxLength={60} onChange={(e) => setJ({ ...j, when: e.target.value })} placeholder="Сегодня вечером" /></label>
      <Btn busy={busy} disabled={j.text.trim().length < 10}>Отправить заявку</Btn></form>
  )
}

const MANY: Record<string, string> = { cleaning: 'Уборка', plumber: 'Сантехники', electrician: 'Электрики', carpenter: 'Плотники', painter: 'Маляры', ac: 'Мастера по кондиционерам', moving: 'Переезд', handyman: 'Мастера на час' }
export function Category() {
  const { cat = '' } = useParams()
  const nav = useNavigate()
  const wide = useWide()
  const { need, toast, user } = useStore()
  const c = CATS.find((x) => x.id === cat), name = MANY[cat] || catName(cat)
  useTitle(name)
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api(`/api/services/${cat}`), [cat])
  const [rev, setRev] = useState<any>(null)
  const [ask, setAsk] = useState(false)
  const write = (id: number) => need(async () => { try { nav(`/chats/${(await api('/api/chats', { body: { topic: 'provider', id } })).id}`) } catch (e) { toast(errText(e)) } })
  const list = err ? <Failed retry={reload} /> : !d ? [0, 1].map((i) => <div key={i} className="mine sk" />) : !d.items.length ? <Empty icon={CAT_ICONS[cat]} title="Мастеров пока нет" text="Оставьте заявку: её увидят мастера, когда появятся в этом разделе."><Link className="btn sec" to={`/services/provider?cat=${cat}`}>Я мастер</Link></Empty>
    : d.items.map((p) => (
      <article key={p.id} className="ms"><Avatar src={p.photo} name={p.name} size={wide ? 64 : 48} /><div className="ms-t"><h2>{p.name}</h2>{p.area && <span className="mut">{p.area}</span>}
        <button className="rate" onClick={() => setRev(p)}>{p.reviews ? <><IconStarFilled size={16} />{comma(p.avg)} · {p.reviews} {plural(p.reviews, 'отзыв', 'отзыва', 'отзывов')}</> : 'Отзывов пока нет'}</button></div><p>{p.about}</p>
        <div className="ms-r"><b>{p.price || 'Цена по договорённости'}</b>{user?.id !== p.user_id && (p.phone || !p.unclaimed) && <div>{p.phone && <a className="btn sec sm" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`} onClick={() => hit('contact', `m${p.id}`)}><IconPhone size={19} />Звонок</a>}{!p.unclaimed && <button className="btn drk sm" onClick={() => write(p.id)}><IconMessage size={19} className="only-p" />Написать</button>}</div>}</div></article>))
  return (
    <main className="catp">{!wide ? <><Top title={name} back="/services" /><div className="p">{c && <p className="mut">{c.text}</p>}{list}</div><div className="dockb"><button className="btn pri" onClick={() => setAsk(true)}>Оставить заявку</button></div><Sheet open={ask} onClose={() => setAsk(false)} title="Оставить заявку"><JobForm cat={cat} done={() => setAsk(false)} /></Sheet></>
      : <div className="w"><nav className="crumbs" aria-label="Где вы"><Link to="/services" className="mut">Услуги</Link><IconChevronRight size={16} /><span>{catName(cat)}</span></nav><h1>{name}</h1>{c && <p className="mut lead-t">{c.text}</p>}<div className="cols"><section className="main" aria-label="Мастера">{list}</section><aside className="side"><div className="box"><h2>Оставить заявку</h2><JobForm cat={cat} /></div></aside></div></div>}
      <Reviews p={rev} onClose={() => setRev(null)} changed={reload} />
    </main>
  )
}

const Stars = ({ n, set }: { n: number; set?: (n: number) => void }) => <span className={`stars ${set ? 'big' : ''}`} role={set ? 'radiogroup' : 'img'} aria-label={set ? 'Оценка' : `${n} из 5`}>{[1, 2, 3, 4, 5].map((x) => (set
  ? <button key={x} type="button" role="radio" aria-checked={n === x} aria-label={`${x} из 5`} className={x <= n ? 'on' : ''} onClick={() => set(x)}><IconStarFilled size={34} /></button>
  : <IconStarFilled key={x} size={16} className={x <= n ? 'on' : ''} />))}</span>

function Reviews({ p, onClose, changed }: { p: any; onClose: () => void; changed: () => void }) {
  const { toast, user } = useStore()
  const [d, setD] = useState<any>(null)
  const [err, setErr] = useState(false)
  const [f, setF] = useState({ stars: 0, text: '' })
  const [busy, setBusy] = useState(false)
  const load = () => { setErr(false); return api(`/api/providers/${p.id}/reviews`).then((r) => { setD(r); const m = r.items.find((x: any) => x.mine); setF({ stars: m?.stars || 0, text: m?.text || '' }) }).catch(() => setErr(true)) }
  useEffect(() => { if (p) { setD(null); load() } }, [p]) // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (g: () => Promise<any>, ok: string) => { setBusy(true); try { await g(); toast(ok); await load(); changed() } catch (e) { toast(errText(e)) } finally { setBusy(false) } }
  const mine = d?.items.some((x: any) => x.mine)
  return (
    <Sheet open={!!p} onClose={onClose} title="Отзывы">
      {err ? <Failed retry={load} /> : !d ? <div className="mine sk" /> : <>
        {d.n > 0 && <div className="avg"><b>{comma(d.avg)}</b><span><Stars n={Math.round(d.avg)} /><small>{d.n} {plural(d.n, 'отзыв', 'отзыва', 'отзывов')}</small></span></div>}
        {d.can ? <form className="revf" onSubmit={(e) => { e.preventDefault(); run(() => api(`/api/providers/${p.id}/reviews`, { body: f }), 'Спасибо за отзыв') }}><h3>{mine ? 'Ваш отзыв' : 'Оцените работу'}</h3><Stars n={f.stars} set={(stars) => setF({ ...f, stars })} />
          <textarea rows={3} maxLength={1000} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Что понравилось, что нет" aria-label="Текст отзыва" /><Btn busy={busy} disabled={!f.stars}>{mine ? 'Обновить отзыв' : 'Отправить отзыв'}</Btn></form>
          : <p className="soft">Отзыв могут оставить те, кто переписывался с мастером на Kvart.</p>}
        {d.items.map((r: any) => <article className="rev" key={r.id}><div><b>{r.by}</b><Stars n={r.stars} /></div>{r.text && <p>{r.text}</p>}<small className="soft">{ago(r.at)}{(r.mine || user?.mod) && <button className="linkb" onClick={() => run(() => api(`/api/reviews/${r.id}`, { method: 'DELETE' }), 'Отзыв удалён')}>Удалить</button>}</small></article>)}
      </>}
    </Sheet>
  )
}

const Pick = ({ v, set, label = 'Что нужно' }: { v: string; set: (s: string) => void; label?: string }) => <div className="field"><span>{label}</span><div className="chips">{[...CATS, { id: 'other', name: 'Другое' }].map((c) => <button type="button" key={c.id} className="chip" aria-pressed={v === c.id} onClick={() => set(c.id)}>{c.name}</button>)}</div></div>

export function Request() {
  useTitle('Заявка на услугу')
  const { finish } = useBack()
  const [sp] = useSearchParams()
  const { toast } = useStore()
  const [f, setF] = useState({ category: sp.get('cat') || '', text: sp.get('text') || '', area: sp.get('area') || '', when: sp.get('when') || 'На этой неделе' })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { setDone((await api('/api/services/request', { body: f })).masters) } catch (x) { toast(errText(x)) } finally { setBusy(false) } }
  if (done != null) return <main className="page narrow done"><IconCircleCheck size={56} stroke={1.3} className="green" /><h1>Заявка отправлена</h1><p>{done ? `Её увидят ${done} ${plural(done, 'мастер', 'мастера', 'мастеров')}. Ответы придут в сообщения.` : 'Мастеров в этом разделе пока нет. Заявка появится у них, как только они зарегистрируются.'}</p><button className="btn pri" onClick={() => finish('/services/mine')}>Мои заявки</button></main>
  return (
    <main className="page narrow"><Top title="Заявка на услугу" back="/services" />
      <form className="form" onSubmit={send}><Pick v={f.category} set={(category) => setF({ ...f, category })} />
        <Field label="Опишите задачу" err={f.text.length > 0 && f.text.trim().length < 10 && 'Напишите чуть подробнее'}><textarea rows={5} maxLength={1500} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Например: капает кран на кухне, нужно посмотреть и починить" /></Field>
        <Field label="Район"><input value={f.area} maxLength={120} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Врачар" /></Field>
        <div className="field"><span>Когда</span><div className="chips">{[...new Set(['Сегодня', 'На этой неделе', 'Не срочно', f.when])].map((w) => <button type="button" key={w} className="chip" aria-pressed={f.when === w} onClick={() => setF({ ...f, when: w })}>{w}</button>)}</div></div>
        <Btn busy={busy} disabled={!f.category || f.text.trim().length < 10}>Отправить мастерам</Btn></form>
    </main>
  )
}

export function ProviderForm() {
  useTitle('Анкета мастера')
  const [sp] = useSearchParams()
  const { finish } = useBack()
  const { user, toast } = useStore()
  const [f, setF] = useState({ category: sp.get('cat') || '', name: user?.name || '', about: '', area: '', price: '', phone: user?.phone || '', photo: null as string | null })
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/api/services/mine').then((r) => { const p = r.cards.find((x: any) => x.category === f.category); if (p) setF({ category: p.category, name: p.name, about: p.about, area: p.area || '', price: p.price || '', phone: p.phone || '', photo: p.photo }) }).catch(() => {}) }, [f.category])
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { await api('/api/services/provider', { body: f }); toast('Анкета отправлена на проверку'); finish('/services/mine') } catch (x) { toast(errText(x)) } finally { setBusy(false) } }
  return (
    <main className="page narrow"><Top title="Анкета мастера" back="/services" />
      <form className="form" onSubmit={send}>
        <label className="avaed"><Avatar src={f.photo} name={f.name || 'М'} size={84} /><span className="linkb">Добавить фото</span><input type="file" accept="image/*" hidden onChange={async (e) => { const x = e.target.files?.[0]; if (x) try { const r = await upload(x, () => {}); setF((y) => ({ ...y, photo: r.url })) } catch (z) { toast(errText(z)) } }} /></label>
        <Pick label="Чем занимаетесь" v={f.category} set={(category) => setF({ ...f, category })} />
        <Field label="Имя"><input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="О себе" err={f.about.length > 0 && f.about.trim().length < 20 && 'Минимум 20 символов'}><textarea rows={5} maxLength={1000} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} placeholder="Что умеете, сколько лет опыта, на каких языках говорите" /></Field>
        <div className="two"><Field label="Районы"><input value={f.area} maxLength={120} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Весь город" /></Field><Field label="Цена"><input value={f.price} maxLength={80} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="от 20 €" /></Field></div>
        <Field label="Телефон" hint="Будет виден в анкете"><input type="tel" value={f.phone} maxLength={32} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+381" /></Field>
        <Btn busy={busy} disabled={!f.category || f.name.trim().length < 2 || f.about.trim().length < 20}>Отправить на проверку</Btn></form>
    </main>
  )
}

const ST: Record<string, [string, string]> = { active: ['Опубликована', 'good'], pending: ['На проверке', 'wait'], rejected: ['Нужно исправить', 'bad'], open: ['Открыта', 'good'], closed: ['Закрыта', 'off'] }
export function ServicesMine() {
  useTitle('Услуги и заявки')
  const nav = useNavigate()
  const { toast } = useStore()
  const { d, err, reload } = useLoad<any>(() => api('/api/services/mine'), [])
  const run = async (f: () => Promise<any>) => { try { await f(); reload() } catch (e) { toast(errText(e)) } }
  return (
    <Cab><main className="page narrow"><Top title="Услуги и заявки" back="/profile" right={<Link className="ib" aria-label="Новая заявка" to="/services/request"><IconPlus size={22} /></Link>} />
      {err ? <Failed retry={reload} /> : d && !d.cards.length && !d.requests.length ? <Empty icon={IconTool} title="Пока пусто" text="Оставьте заявку или разместите анкету мастера."><Link className="btn pri" to="/services/request">Оставить заявку</Link><Link className="btn sec" to="/services/provider">Я мастер</Link></Empty> : d && <>
        {d.inbox.length > 0 && <><h2>Заявки для вас</h2>{d.inbox.map((r: any) => <article className="master" key={r.id}><b>{catName(r.category)}{r.area && ` · ${r.area}`}</b><p>{r.text}</p><small className="soft">{r.by} · {r.when} · {ago(r.at)}</small><button className="btn drk" onClick={() => run(async () => nav(`/chats/${(await api('/api/chats', { body: { topic: 'request', id: r.id } })).id}`))}>Ответить</button></article>)}</>}
        {d.requests.length > 0 && <><h2>Мои заявки</h2>{d.requests.map((r: any) => <article className="master" key={r.id}><b>{catName(r.category)} <i className={`st ${ST[r.status]?.[1]}`}>{ST[r.status]?.[0]}</i></b><p>{r.text}</p><small className="soft">{ago(r.at)}</small>{r.status === 'open' && <button className="btn sec" onClick={() => run(() => api(`/api/services/request/${r.id}/close`, { method: 'POST' }))}>Закрыть заявку</button>}</article>)}</>}
        {d.cards.length > 0 && <><h2>Мои анкеты</h2>{d.cards.map((p: any) => <article className="master" key={p.id}><b>{catName(p.category)} <i className={`st ${ST[p.status]?.[1]}`}>{ST[p.status]?.[0]}</i></b><p>{p.about}</p>{p.reason && <p className="error">{p.reason}</p>}<div className="acts"><Link className="btn sec sm" to={`/services/provider?cat=${p.category}`}>Изменить</Link><button className="ib brd" aria-label="Удалить анкету" onClick={() => run(() => api(`/api/services/provider/${p.id}`, { method: 'DELETE' }))}><IconTrash size={17} /></button></div></article>)}</>}
      </>}
    </main></Cab>
  )
}

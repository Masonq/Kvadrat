import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconArrowRight, IconChevronDown, IconMessageCircleFilled, IconPhoneFilled, IconPlus, IconTrash, IconHeartFilled } from '@tabler/icons-react'
import { api, upload } from '../api'
import { CATS, ago, catName, errText, plural } from '../lib'
import { useStore } from '../store'
import { Art, Avatar, Btn, Empty, Failed, Field, Top, useLoad, useTitle } from '../ui'

export function Services() {
  useTitle('Услуги')
  const { d } = useLoad<{ counts: Record<string, number> }>(() => api('/api/services'), [])
  const [all, setAll] = useState(false)
  return (
    <main className="page serv">
      <section className="kv"><div><h1>Kvart</h1><p>Ваш дом, наши услуги</p></div><Art n="s_bunny" className="sway" /></section>
      <div className="easy"><i><IconHeartFilled size={26} className="beat" /></i><span><b>Делаем жизнь дома проще</b>Мастера, которые говорят по-русски</span></div>
      <div className="sec"><h2>Наши услуги</h2>{!all && <button className="pillb" onClick={() => setAll(true)}>Все услуги <IconChevronDown size={18} /></button>}</div>
      <div className="cats">{CATS.slice(0, all ? 99 : 6).map((c, i) => (
        <motion.div key={c.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: (i % 6) * 0.05, type: 'spring', stiffness: 260, damping: 22 }}>
          <Link to={`/services/${c.id}`} className={`cat ${c.tone}`}><Art n={c.art} /><b>{c.name}</b><span>{c.text}</span>{!!d?.counts[c.id] && <em>{d.counts[c.id]} {plural(d.counts[c.id], 'мастер', 'мастера', 'мастеров')}</em>}</Link>
        </motion.div>))}</div>
      <div className="helpc"><Art n="s_plant" /><span><b>Не знаете, кто нужен?</b>Опишите проблему, мастера ответят сами</span><Link className="btn coral" to="/services/request">Заявка <IconArrowRight size={20} /></Link></div>
      <div className="helpc sand"><Art n="h_re" /><span><b>Вы мастер?</b>Разместите анкету бесплатно</span><Link className="btn mint" to="/services/provider">Анкета</Link></div>
      <p className="trust"><IconHeartFilled size={15} /><IconHeartFilled size={15} /><IconHeartFilled size={15} />Анкеты проверяем · Без комиссии · Рядом <Art n="s_leaf" w={24} /></p>
    </main>
  )
}

export function Category() {
  const { cat = '' } = useParams()
  const nav = useNavigate()
  const { need, toast, user } = useStore()
  const c = CATS.find((x) => x.id === cat)
  useTitle(catName(cat))
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api(`/api/services/${cat}`), [cat])
  const write = (id: number) => need(async () => { try { nav(`/chats/${(await api('/api/chats', { body: { topic: 'provider', id } })).id}`) } catch (e) { toast(errText(e)) } })
  return (
    <main className="page narrow"><Top title={catName(cat)} back="/services" />
      {c && <div className={`cat-h ${c.tone}`}><Art n={c.art} /><span>{c.text}<Link className="btn coral" to={`/services/request?cat=${cat}`}>Оставить заявку</Link></span></div>}
      {err ? <Failed retry={reload} /> : !d ? [0, 1].map((i) => <div key={i} className="mine sk" />) : !d.items.length ? <Empty art="s_plant" title="Мастеров пока нет" text="Оставьте заявку: её увидят мастера, когда появятся в этом разделе."><Link className="btn mint" to={`/services/provider?cat=${cat}`}>Я мастер</Link></Empty>
        : d.items.map((p) => (
          <article key={p.id} className="master"><div><Avatar src={p.photo} name={p.name} size={64} /><span><b>{p.name}</b>{p.area && <small>{p.area}</small>}{p.price && <strong>{p.price}</strong>}</span></div><p>{p.about}</p>
            {user?.id !== p.user_id && <div className="two">{p.phone && <a className="btn peach" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}><IconPhoneFilled size={20} />Позвонить</a>}<button className="btn mint" onClick={() => write(p.id)}><IconMessageCircleFilled size={20} />Написать</button></div>}</article>))}
    </main>
  )
}

const Pick = ({ v, set }: { v: string; set: (s: string) => void }) => <div className="field"><span>Что нужно</span><div className="chips">{[...CATS, { id: 'other', name: 'Другое' }].map((c) => <button type="button" key={c.id} className={`chip ${v === c.id ? 'on' : ''}`} aria-pressed={v === c.id} onClick={() => set(c.id)}>{c.name}</button>)}</div></div>

export function Request() {
  useTitle('Заявка на услугу')
  const [sp] = useSearchParams()
  const { toast } = useStore()
  const [f, setF] = useState({ category: sp.get('cat') || '', text: '', area: '', when: 'На этой неделе' })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { setDone((await api('/api/services/request', { body: f })).masters) } catch (x) { toast(errText(x)) } finally { setBusy(false) } }
  if (done != null) return <main className="page narrow done"><Art n="s_bunny" w={190} className="sway" /><h1>Заявка отправлена</h1><p>{done ? `Её увидят ${done} ${plural(done, 'мастер', 'мастера', 'мастеров')}. Ответы придут в сообщения.` : 'Мастеров в этом разделе пока нет. Заявка появится у них, как только они зарегистрируются.'}</p><Link className="btn peach" to="/services/mine">Мои заявки</Link></main>
  return (
    <main className="page narrow"><Top title="Заявка на услугу" back />
      <form className="form" onSubmit={send}><Pick v={f.category} set={(category) => setF({ ...f, category })} />
        <Field label="Опишите задачу" err={f.text.length > 0 && f.text.trim().length < 10 && 'Напишите чуть подробнее'}><textarea rows={5} maxLength={1500} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Например: капает кран на кухне, нужно посмотреть и починить" /></Field>
        <Field label="Район"><input value={f.area} maxLength={120} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Врачар" /></Field>
        <div className="field"><span>Когда</span><div className="chips">{['Сегодня', 'На этой неделе', 'Не срочно'].map((w) => <button type="button" key={w} className={`chip ${f.when === w ? 'on' : ''}`} onClick={() => setF({ ...f, when: w })}>{w}</button>)}</div></div>
        <Btn busy={busy} disabled={!f.category || f.text.trim().length < 10}>Отправить мастерам</Btn></form>
    </main>
  )
}

export function ProviderForm() {
  useTitle('Анкета мастера')
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const { user, toast } = useStore()
  const [f, setF] = useState({ category: sp.get('cat') || '', name: user?.name || '', about: '', area: '', price: '', phone: user?.phone || '', photo: null as string | null })
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/api/services/mine').then((r) => { const p = r.cards.find((x: any) => x.category === f.category); if (p) setF({ category: p.category, name: p.name, about: p.about, area: p.area || '', price: p.price || '', phone: p.phone || '', photo: p.photo }) }).catch(() => {}) }, [f.category])
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { await api('/api/services/provider', { body: f }); toast('Анкета отправлена на проверку'); nav('/services/mine') } catch (x) { toast(errText(x)) } finally { setBusy(false) } }
  return (
    <main className="page narrow"><Top title="Анкета мастера" back />
      <form className="form" onSubmit={send}>
        <label className="avaed"><Avatar src={f.photo} name={f.name || 'М'} size={84} /><span className="linkb">Добавить фото</span><input type="file" accept="image/*" hidden onChange={async (e) => { const x = e.target.files?.[0]; if (x) try { const r = await upload(x, () => {}); setF((y) => ({ ...y, photo: r.url })) } catch (z) { toast(errText(z)) } }} /></label>
        <Pick v={f.category} set={(category) => setF({ ...f, category })} />
        <Field label="Имя"><input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="О себе" err={f.about.length > 0 && f.about.trim().length < 20 && 'Минимум 20 символов'}><textarea rows={5} maxLength={1000} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} placeholder="Что умеете, сколько лет опыта, на каких языках говорите" /></Field>
        <div className="two"><Field label="Районы"><input value={f.area} maxLength={120} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Весь город" /></Field><Field label="Цена"><input value={f.price} maxLength={80} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="от 20 €" /></Field></div>
        <Field label="Телефон" hint="Будет виден в анкете"><input type="tel" value={f.phone} maxLength={32} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+381" /></Field>
        <Btn busy={busy} disabled={!f.category || f.name.trim().length < 2 || f.about.trim().length < 20}>Отправить на проверку</Btn></form>
    </main>
  )
}

const ST: Record<string, [string, string]> = { active: ['Опубликована', 'mint'], pending: ['На проверке', 'sand'], rejected: ['Нужно исправить', 'coralb'], open: ['Открыта', 'mint'], closed: ['Закрыта', 'grey'] }
export function ServicesMine() {
  useTitle('Услуги и заявки')
  const nav = useNavigate()
  const { toast } = useStore()
  const { d, err, reload } = useLoad<any>(() => api('/api/services/mine'), [])
  const run = async (f: () => Promise<any>) => { try { await f(); reload() } catch (e) { toast(errText(e)) } }
  return (
    <main className="page narrow"><Top title="Услуги и заявки" back="/profile" right={<Link className="round" aria-label="Новая заявка" to="/services/request"><IconPlus size={22} /></Link>} />
      {err ? <Failed retry={reload} /> : d && !d.cards.length && !d.requests.length ? <Empty art="h_us" title="Пока пусто" text="Оставьте заявку или разместите анкету мастера."><Link className="btn peach" to="/services/request">Оставить заявку</Link><Link className="btn soft" to="/services/provider">Я мастер</Link></Empty> : d && <>
        {d.inbox.length > 0 && <><h2>Заявки для вас</h2>{d.inbox.map((r: any) => <article className="master" key={r.id}><b>{catName(r.category)}{r.area && ` · ${r.area}`}</b><p>{r.text}</p><small className="soft">{r.by} · {r.when} · {ago(r.at)}</small><button className="btn mint" onClick={() => run(async () => nav(`/chats/${(await api('/api/chats', { body: { topic: 'request', id: r.id } })).id}`))}>Ответить</button></article>)}</>}
        {d.requests.length > 0 && <><h2>Мои заявки</h2>{d.requests.map((r: any) => <article className="master" key={r.id}><b>{catName(r.category)} <i className={`st ${ST[r.status]?.[1]}`}>{ST[r.status]?.[0]}</i></b><p>{r.text}</p><small className="soft">{ago(r.at)}</small>{r.status === 'open' && <button className="btn soft" onClick={() => run(() => api(`/api/services/request/${r.id}/close`, { method: 'POST' }))}>Закрыть заявку</button>}</article>)}</>}
        {d.cards.length > 0 && <><h2>Мои анкеты</h2>{d.cards.map((p: any) => <article className="master" key={p.id}><b>{catName(p.category)} <i className={`st ${ST[p.status]?.[1]}`}>{ST[p.status]?.[0]}</i></b><p>{p.about}</p>{p.reason && <p className="error">{p.reason}</p>}<div className="acts"><Link className="chip" to={`/services/provider?cat=${p.category}`}>Изменить</Link><button className="chip" aria-label="Удалить анкету" onClick={() => run(() => api(`/api/services/provider/${p.id}`, { method: 'DELETE' }))}><IconTrash size={17} /></button></div></article>)}</>}
      </>}
    </main>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { IconRocket, IconPlugConnected, IconMail, IconLanguage, IconCloudUpload, IconWorld, IconFileText, IconDatabase, IconShare2, IconAlertTriangle, IconBrandTelegram, IconBuildingCommunity, IconChartBar, IconCheck, IconChevronRight, IconCircleCheckFilled, IconClipboardList, IconClock, IconDatabaseImport, IconDotsVertical, IconExternalLink, IconEye, IconFlag, IconHeart, IconHome, IconHomeCheck, IconLayoutDashboard, IconMenu2, IconMessage, IconPhone, IconPlus, IconSearch, IconTool, IconUserPlus, IconUsers, IconX, IconAdjustments, IconArrowLeft } from '@tabler/icons-react'
import { api } from '../api'
import { before, leave } from '../back'
import { Gallery } from '../Gallery'
import { CATS, ago, catName, dealName, district, errText, num, per, plural, price, roomsName, sum, size } from '../lib'
import { useStore } from '../store'
import { Avatar, Btn, Failed, Field, Photo, Sheet, Top, useLoad, useTitle } from '../ui'

type Icon = typeof IconHome
const TABS: [string, string, Icon, boolean][] = [
  ['sum', 'Обзор', IconLayoutDashboard, true], ['queue', 'Объявления', IconHomeCheck, true], ['masters', 'Мастера', IconTool, true], ['reqs', 'Заявки', IconClipboardList, false],
  ['users', 'Люди', IconUsers, false], ['stat', 'Метрики', IconChartBar, false], ['src', 'Сбор', IconDatabaseImport, false], ['promo', 'Продвижение', IconRocket, false], ['con', 'Подключения', IconPlugConnected, false], ['cfg', 'Пороги', IconAdjustments, false]]
const WHY = ['Чужие фото или водяные знаки', 'Неверная цена', 'Неверный адрес', 'Мало информации', 'Дубликат', 'Похоже на обман', 'Квартира уже сдана', 'Запрещённый текст']
const REP: Record<string, string> = { scam: 'Обман', gone: 'Уже сдано', price: 'Другая цена', photos: 'Чужие фото', agent: 'Агент', other: 'Другое' }
const day = (x: string) => new Date(x + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })

export default function Admin() {
  useTitle('Админка')
  const { user, ready, setUser, signIn } = useStore()
  const [sp, setSp] = useSearchParams()
  const [code, setCode] = useState('')
  const [bad, setBad] = useState('')
  const [more, setMore] = useState(false)
  const [p, setP] = useState<any>(null)
  const tabs = TABS.filter((t) => user?.admin || t[3])
  const tab = tabs.find((t) => t[0] === sp.get('t'))?.[0] || 'sum'
  const nav = useNavigate()
  // the overview is the first page of the admin: every section opens from it and «back» returns to it
  const go = (t: string, show?: string) => { setMore(false); leave(() => {
    if (t !== 'sum') setSp({ t, ...(show ? { show } : {}) }, { replace: tab !== 'sum' })
    else if (tab === 'sum') scrollTo(0, 0)
    else if (before() === '/admin') nav(-1)
    else setSp({}, { replace: true })
  }) }
  const seen = useRef(tab)
  useEffect(() => { if (seen.current !== tab) { seen.current = tab; scrollTo(0, 0) } }, [tab])
  useEffect(() => { if (user?.mod) api('/api/admin/panel').then(setP).catch(() => {}) }, [user?.mod, tab])
  if (!ready) return <main className="page narrow"><Top title="Админка" back="/" /><div className="mine sk" /></main>
  if (!user?.mod) return (
    <main className="page narrow"><Top title="Админка" back="/" /><form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBad('')
      try { const r = await api('/api/auth/admin', { body: { code } }); if (r.token) await signIn(r.token, r.user); else setUser(r.user) } catch (x) { setBad(errText(x)) }
    }}>
      <p>Введите код администратора. Регистрация не нужна.</p>
      <input className="inp" type="text" value={code} onChange={(e) => { setCode(e.target.value); setBad('') }} placeholder="Код администратора" aria-label="Код администратора" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {bad && <p className="error" role="alert">{bad}</p>}
      <p className="soft">Код сервер показал в конце установки, в строке ADMIN_CODE.</p>
      <Btn disabled={!code.trim()}>Войти в админку</Btn></form></main>)
  const todo: Record<string, number> = { queue: (p?.pending || 0) + (p?.reports || 0), masters: p?.masters_pending || 0 }
  const Item = ({ t }: { t: (typeof TABS)[number] }) => { const I = t[2]; return <button className={`a-nav ${tab === t[0] ? 'on' : ''}`} aria-current={tab === t[0] ? 'page' : undefined} onClick={() => go(t[0])}><I size={22} /><span>{t[1]}</span>{todo[t[0]] > 0 && <em>{num(todo[t[0]])}</em>}</button> }
  const rest = tabs.slice(3)
  return (
    <div className="a">
      <aside className="a-side"><Link to="/" className="logo"><img src="/art/h_zh.webp?v=2" alt="" />Kvart</Link><nav>{tabs.map((t) => <Item key={t[0]} t={t} />)}</nav><Link to="/" className="a-nav a-exit"><IconArrowLeft size={22} /><span>На сайт</span></Link></aside>
      <main className="a-main">
        <header className="a-top">{tab !== 'sum' && <button className="round" aria-label="Назад к обзору" onClick={() => go('sum')}><IconArrowLeft size={22} /></button>}<h1>{tabs.find((t) => t[0] === tab)![1]}</h1>{tab === 'sum' && <Link to="/" className="a-site"><IconHome size={18} />На сайт</Link>}</header>
        {tab === 'sum' ? <Overview p={p} go={go} full={user.admin} /> : tab === 'queue' ? <Queue show={sp.get('show') || 'wait'} setShow={(show) => setSp({ t: 'queue', show }, { replace: true })} p={p} /> : tab === 'masters' ? <Masters /> : tab === 'reqs' ? <Reqs /> : tab === 'users' ? <Users /> : tab === 'stat' ? <Stat /> : tab === 'src' ? <Src /> : tab === 'promo' ? <Promo /> : tab === 'con' ? <Con /> : <Cfg />}
      </main>
      <nav className="a-bar" aria-label="Разделы админки">{tabs.slice(0, 3).map((t) => <Item key={t[0]} t={t} />)}{rest.length > 0 && <button className={`a-nav ${rest.some((t) => t[0] === tab) ? 'on' : ''}`} onClick={() => setMore(true)}><IconMenu2 size={22} /><span>Ещё</span></button>}</nav>
      <Sheet open={more} onClose={() => setMore(false)} title="Разделы"><div className="a-more">{rest.map((t) => { const I = t[2]; return <button key={t[0]} className={tab === t[0] ? 'on' : ''} onClick={() => go(t[0])}><i><I size={24} /></i>{t[1]}</button> })}</div></Sheet>
    </div>
  )
}

const Card = ({ title, right, children, className = '' }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) => <section className={`a-card ${className}`}>{title && <div className="a-card-h"><h2>{title}</h2>{right}</div>}{children}</section>
const Pills = ({ v, set, items }: { v: string; set: (v: string) => void; items: [string, string, number?][] }) => <div className="a-pills" role="tablist">{items.map(([k, l, n]) => <button key={k} role="tab" aria-selected={v === k} className={v === k ? 'on' : ''} onClick={() => set(k)}>{l}{!!n && <em>{n}</em>}</button>)}</div>
const Nothing = ({ t, x }: { t: string; x?: string }) => <Card className="a-none"><IconCircleCheckFilled size={40} /><b>{t}</b>{x && <p>{x}</p>}</Card>
const Wait = () => <><div className="a-card sk a-sk" /><div className="a-card sk a-sk" /></>

function Bars({ d, k, h = 150 }: { d: any[]; k: string; h?: number }) {
  const max = Math.max(1, ...d.map((x) => x[k]))
  return <div className="bars" style={{ height: h }} role="img" aria-label={`По дням, максимум ${max}`}>{d.map((x) => <i key={x.day} title={`${day(x.day)}: ${x[k]}`}><b style={{ height: `${(x[k] / max) * 100}%` }} /></i>)}</div>
}

function Overview({ p, go, full }: { p: any; go: (t: string, show?: string) => void; full: boolean }) {
  const { d: m } = useLoad<any>(() => (full ? api('/api/admin/metrics?days=30') : Promise.resolve(null)), [full])
  if (!p) return <Wait />
  const late = p.pending_oldest && Date.now() - +new Date(p.pending_oldest) > 432e5
  const Todo = ({ n, t, x, I, on }: { n: number; t: string; x: string; I: Icon; on: () => void }) => <button className={`a-todo ${n ? 'hot' : ''}`} onClick={on}><i><I size={24} /></i><span><b>{num(n)}</b>{t}<small>{x}</small></span><IconChevronRight size={20} /></button>
  const Row = ({ I, t, n, x }: { I: Icon; t: string; n: number; x?: string }) => <div className="a-kv"><I size={20} /><span>{t}</span>{x && <small>{x}</small>}<b>{num(n)}</b></div>
  const week = m?.days.slice(-7).reduce((a: number, x: any) => a + x.visitors, 0), prev = m?.days.slice(-14, -7).reduce((a: number, x: any) => a + x.visitors, 0)
  return <>
    <div className="a-todos">
      <Todo n={p.pending} t="на проверке" x={late ? `самое старое ждёт ${ago(p.pending_oldest).replace(' назад', '')}` : 'объявления от людей'} I={IconHomeCheck} on={() => go('queue')} />
      <Todo n={p.reports} t="с жалобами" x="объявления, на которые пожаловались" I={IconFlag} on={() => go('queue', 'reports')} />
      <Todo n={p.masters_pending} t={plural(p.masters_pending, 'анкета мастера', 'анкеты мастеров', 'анкет мастеров')} x="ждут проверки" I={IconTool} on={() => go('masters')} />
    </div>
    {full && <Card title="Посетители" right={<button className="linkb" onClick={() => go('stat')}>Подробнее</button>}>{m ? <><p className="a-big">{num(week)}<small>за неделю{prev > 0 && `, ${week >= prev ? '+' : '−'}${Math.abs(Math.round((week / prev - 1) * 100))}% к прошлой`}</small></p><Bars d={m.days} k="visitors" h={96} /><div className="bars-x"><span>{day(m.days[0].day)}</span><span>сегодня</span></div></> : <div className="sk a-sk" />}</Card>}
    <div className="a-two">
      <Card title="Квартиры"><Row I={IconBuildingCommunity} t="Сейчас в поиске" n={p.live} /><Row I={IconPlus} t="Новые за сутки" n={p.new_day} /><Row I={IconHome} t="Размещены на Kvart" n={p.own} /><Row I={IconHeart} t="Добавили в избранное" n={p.favs} /></Card>
      <Card title="Люди"><Row I={IconUsers} t="Всего" n={p.users} /><Row I={IconUserPlus} t="Новые за неделю" n={p.users_week} /><Row I={IconMessage} t="Сообщения за сутки" n={p.messages_day} /><Row I={IconTool} t="Мастера" n={p.masters} /><Row I={IconClipboardList} t="Открытые заявки" n={p.requests_open} /></Card>
    </div></>
}

const CHECK = ['Фото этой квартиры, без водяных знаков', 'Цена похожа на цены района', 'Адрес и район совпадают', 'Описание без лишних ссылок и обмана', 'Нет такого же объявления', 'Никому не отказывают из-за национальности']
function Checklist() {
  const [on, setOn] = useState<number[]>([])
  return <details className="chk"><summary>Чек-лист <b>{on.length} из {CHECK.length}</b></summary><div className="checks">{CHECK.map((c, i) => <button key={c} role="checkbox" aria-checked={on.includes(i)} onClick={() => setOn(on.includes(i) ? on.filter((x) => x !== i) : [...on, i])}><i>{on.includes(i) && <IconCheck size={15} stroke={3} />}</i>{c}</button>)}</div></details>
}

function Queue({ show, setShow, p }: { show: string; setShow: (s: string) => void; p: any }) {
  const { toast } = useStore()
  const { d, setD, err, reload } = useLoad<{ items: any[] }>(() => { setD(null); return api(`/api/admin/queue?show=${show}`) }, [show])
  const [no, setNo] = useState<any>(null)
  const [why, setWhy] = useState('')
  const [gal, setGal] = useState<{ p: string[]; i: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (id: number, f: () => Promise<any>, t: string) => { setBusy(true); try { await f(); setD((x) => (x ? { items: x.items.filter((y) => y.id !== id) } : x)); toast(t) } catch (e) { toast(errText(e)) } finally { setBusy(false) } }
  const mod = (x: any, action: string, reason?: string) => run(x.id, () => api(`/api/admin/moderation/${x.id}`, { body: { action, reason } }), action === 'approve' ? 'Опубликовано' : 'Отклонено')
  const rep = (x: any, action: string) => run(x.id, () => api(`/api/admin/reports/${x.id}`, { body: { action } }), action === 'hide' ? 'Скрыто' : 'Жалобы закрыты')
  const apart = async (x: any, q: any) => { try { await api(`/api/admin/dups/${q.id}`, { body: { same: false } }); setD({ items: d!.items.map((y) => (y.id === x.id ? { ...y, dups: y.dups.filter((z: any) => z.id !== q.id) } : y)) }) } catch (e) { toast(errText(e)) } }
  return <>
    <Pills v={show} set={setShow} items={[['wait', 'На проверке', p?.pending], ['old', 'Больше 12 часов'], ['reports', 'Жалобы', p?.reports], ['parsed', 'Собранные']]} />
    {err ? <Failed retry={reload} /> : !d ? <Wait /> : !d.items.length ? <Nothing t="Всё разобрано" x="Новые объявления появятся здесь." /> : <div className={show === 'parsed' ? 'a-list' : 'a-queue'}>{d.items.map((x) => {
      const own = x.status === 'pending' && x.source === 'user'
      if (show === 'parsed') return <article className="a-row" key={x.id}><button className="a-th" onClick={() => setGal({ p: x.photos, i: 0 })} aria-label="Фото"><Photo src={x.photos[0]} /></button><Link to={`/l/${x.id}`} className="a-row-t"><b>{price(x.price)}{per(x.deal)}</b><span>{roomsName(x.rooms)}{x.m2 && `, ${size(x.m2)} м²`}</span><small>{[x.address || district(x.district), x.source_name, ago(x.posted_at)].filter(Boolean).join(' · ')}</small></Link>{x.warnings.length > 0 && <IconAlertTriangle size={20} className="a-warn-i" aria-label={x.warnings.join(', ')} />}<button className="round flatb" aria-label="Скрыть объявление" disabled={busy} onClick={() => rep(x, 'hide')}><IconX size={20} /></button></article>
      const facts: [string, ReactNode][] = [['Адрес', [x.address, district(x.district)].filter(Boolean).join(', ') || 'нет'], ['Этаж', x.floor == null ? 'не указан' : `${x.floor}${x.total_floors ? ` из ${x.total_floors}` : ''}`], ['За м²', x.price_m2 ? sum(x.price_m2) : 'нет'], ['Залог', x.deposit ? sum(x.deposit) : 'нет'], ['Удобства', [x.terrace && 'балкон', x.elevator && 'лифт', x.parking && 'парковка', x.ac && 'кондиционер', x.pets && 'можно с питомцем'].filter(Boolean).join(', ') || 'не указаны'], ['Контакты', Object.values(x.contacts || {}).filter((v) => typeof v === 'string').join(', ') || 'нет']]
      return <article className="a-card a-item" key={x.id}>
        <div className="a-ph"><button onClick={() => setGal({ p: x.photos, i: 0 })} aria-label="Открыть фото"><Photo src={x.photos[0]} /><em>{num(x.photos.length)} фото</em></button><div>{x.photos.slice(1, x.photos.length > 6 ? 7 : 4).map((u: string, i: number) => <button key={u} onClick={() => setGal({ p: x.photos, i: i + 1 })} aria-label={`Фото ${i + 2}`}><Photo src={u} /></button>)}</div></div>
        <div className="a-body">
          <div className="a-ttl"><b>{price(x.price)}<small>{per(x.deal)}</small></b><span>{dealName(x.deal)}</span><Link to={`/l/${x.id}`} className="round flatb" aria-label="Открыть страницу"><IconExternalLink size={20} /></Link></div>
          <h3>{roomsName(x.rooms)}{x.m2 && `, ${size(x.m2)} м²`}</h3>
          {x.warnings.length > 0 && <div className="warn">{x.warnings.map((w: string) => <span key={w}><IconAlertTriangle size={16} />{w}</span>)}</div>}
          {x.reports.length > 0 && <div className="a-reps">{x.reports.map((r: any, i: number) => <p key={i}><IconFlag size={17} /><span><b>{REP[r.reason]}</b>{r.text && `: ${r.text}`}<small>{ago(r.at)}</small></span></p>)}</div>}
          <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {x.description && <Clamp t={x.description} />}
          {x.dups.map((q: any) => <div className="dup" key={q.id}><b>{q.hard ? 'Почти наверняка дубликат' : 'Проверьте: возможно дубликат'}</b><div>{[x, q.other].map((o: any, i: number) => <Link to={`/l/${o.id}`} key={i}><Photo src={o.photos[0]} /><b>{price(o.price)}</b><span>{o.m2 && `${size(o.m2)} м²`}{o.address && `, ${o.address}`}</span><small>{i ? `Уже есть, ${o.source === 'user' ? 'Kvart' : o.source_name || o.source}` : 'Это объявление'}</small></Link>)}</div>
            <small>{[q.photo_dist != null && `фото похожи на ${Math.round(100 - (q.photo_dist / 64) * 100)}%`, q.text_sim && `текст на ${Math.round(q.text_sim * 100)}%`].filter(Boolean).join(', ')}</small>
            <div className="acts"><button className="chip" onClick={() => run(x.id, () => api(`/api/admin/dups/${q.id}`, { body: { same: true } }), 'Отклонено как дубликат')}>Одна и та же</button><button className="chip" onClick={() => apart(x, q)}>Разные</button></div></div>)}
          {x.author && <div className="a-by"><Avatar name={x.author.name} size={34} /><span><b>{x.author.name || 'Без имени'}</b><small>{[x.author.email, `с ${new Date(x.author.since).toLocaleDateString('ru-RU')}`].filter(Boolean).join(' · ')}</small></span><small><IconClock size={15} />{ago(x.waiting_since).replace(' назад', '')}</small></div>}
          {own && <Checklist />}
          <div className="a-acts">{own ? <><Btn className="mint" disabled={busy} onClick={() => mod(x, 'approve')}><IconCheck size={20} />Одобрить</Btn><Btn className="soft" disabled={busy} onClick={() => { setNo(x); setWhy('') }}>Отклонить</Btn></>
            : <>{x.reports.length > 0 && <Btn className="mint" disabled={busy} onClick={() => rep(x, 'dismiss')}><IconCheck size={20} />Всё в порядке</Btn>}<Btn className="soft" disabled={busy} onClick={() => rep(x, 'hide')}>Скрыть</Btn></>}</div>
        </div></article>
    })}</div>}
    <Reason open={!!no} onClose={() => setNo(null)} title="Почему отклоняем?" items={WHY} why={why} setWhy={setWhy} ok={() => { mod(no, 'reject', why.trim()); setNo(null) }} />
    {gal && <Gallery photos={gal.p} start={gal.i} onClose={() => setGal(null)} />}
  </>
}
function Clamp({ t }: { t: string }) {
  const [o, setO] = useState(false)
  return <div className="a-text"><p className={o ? '' : 'cl'}>{t}</p>{t.length > 180 && <button className="linkb" onClick={() => setO(!o)}>{o ? 'Свернуть' : 'Читать полностью'}</button>}</div>
}
const Reason = ({ open, onClose, title, items, why, setWhy, ok }: { open: boolean; onClose: () => void; title: string; items: string[]; why: string; setWhy: (s: string) => void; ok: () => void }) => (
  <Sheet open={open} onClose={onClose} title={title} foot={<Btn disabled={!why.trim()} onClick={ok}>Отклонить</Btn>}><p className="soft">Человек увидит эту причину в уведомлении.</p><div className="chips">{items.map((w) => <button key={w} className={`chip ${why === w ? 'on' : ''}`} onClick={() => setWhy(w)}>{w}</button>)}</div><textarea rows={3} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Или напишите свою причину" aria-label="Причина" /></Sheet>)

function Masters() {
  const { toast } = useStore()
  const [st, setSt] = useState('pending')
  const [no, setNo] = useState<number | null>(null)
  const [why, setWhy] = useState('')
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api(`/api/admin/providers?status=${st}`), [st])
  const act = async (id: number, action: string, reason?: string) => { try { await api(`/api/admin/providers/${id}`, { body: { action, reason } }); toast(action === 'approve' ? 'Анкета опубликована' : 'Анкета отклонена'); reload() } catch (e) { toast(errText(e)) } }
  const [add, setAdd] = useState(false)
  return <><div className="a-addm"><Btn className="peach" onClick={() => setAdd(true)}><IconPlus size={20} />Добавить мастера</Btn></div><AddMaster open={add} onClose={() => { setAdd(false); reload() }} />
    <Pills v={st} set={setSt} items={[['pending', 'На проверке'], ['active', 'Опубликованы'], ['rejected', 'Отклонены']]} />
    {err ? <Failed retry={reload} /> : !d ? <Wait /> : !d.items.length ? <Nothing t={st === 'pending' ? 'Новых анкет нет' : 'Здесь пусто'} /> : <div className="a-queue">{d.items.map((p) => <article className="a-card a-item a-person" key={p.id}><div className="a-body"><div className="a-by top"><Avatar src={p.photo} name={p.name} size={54} /><span><b>{p.name}</b><small>{catName(p.category)}</small></span></div><Clamp t={p.about} />
      <dl><div><dt>Районы</dt><dd>{p.area || 'не указаны'}</dd></div><div><dt>Цена</dt><dd>{p.price || 'не указана'}</dd></div><div><dt>Телефон</dt><dd>{p.phone || 'нет'}</dd></div></dl>{p.reason && <p className="error">{p.reason}</p>}
      <div className="a-acts">{p.status !== 'active' && <Btn className="mint" onClick={() => act(p.id, 'approve')}><IconCheck size={20} />Одобрить</Btn>}{p.status !== 'rejected' && <Btn className="soft" onClick={() => { setNo(p.id); setWhy('') }}>Отклонить</Btn>}</div></div></article>)}</div>}
    <Reason open={no != null} onClose={() => setNo(null)} title="Почему отклоняем?" items={['Расскажите подробнее об опыте', 'Неверная категория', 'Добавьте телефон', 'Похоже на рекламу']} why={why} setWhy={setWhy} ok={() => { act(no!, 'reject', why.trim()); setNo(null) }} /></>
}

function Reqs() {
  const { toast } = useStore()
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api('/api/admin/requests'), [])
  if (err) return <Failed retry={reload} />
  if (!d) return <Wait />
  if (!d.items.length) return <Nothing t="Заявок пока нет" x="Когда человек опишет задачу мастерам, она появится здесь." />
  return <div className="a-list">{d.items.map((r) => <article className="a-row tall" key={r.id}><span className="a-ic"><IconTool size={20} /></span><div className="a-row-t"><b>{catName(r.category)} <i className={`st ${r.status === 'open' ? 'mint' : 'grey'}`}>{{ open: 'открыта', closed: 'закрыта', hidden: 'скрыта' }[r.status as string]}</i></b><p className="a-sel">{r.text}</p><small>{[r.by, r.area, r.when, ago(r.at)].filter(Boolean).join(' · ')}</small></div>{r.status === 'open' && <button className="round flatb" aria-label="Скрыть заявку" onClick={() => api(`/api/admin/requests/${r.id}/hide`, { method: 'POST' }).then(reload).catch((e) => toast(errText(e)))}><IconX size={20} /></button>}</article>)}</div>
}

function Users() {
  const { toast, user } = useStore()
  const [q, setQ] = useState('')
  const [ask, setAsk] = useState('')
  const [u, setU] = useState<any>(null)
  const [ban, setBan] = useState(false)
  useEffect(() => { const t = setTimeout(() => setAsk(q), 300); return () => clearTimeout(t) }, [q])
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api(`/api/admin/users?q=${encodeURIComponent(ask)}`), [ask])
  const act = (action: string, ok: string) => api(`/api/admin/users/${u.id}`, { body: { action } }).then(() => { toast(ok); setU(null); reload() }).catch((e) => toast(errText(e)))
  return <><label className="searchbar real a-find"><IconSearch size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Имя, почта или телефон" aria-label="Поиск людей" /></label>
    {err ? <Failed retry={reload} /> : !d ? <Wait /> : !d.items.length ? <Nothing t="Никого не нашли" /> : <div className="a-list">{d.items.map((x) => <article className="a-row" key={x.id}><Avatar name={x.name} size={44} /><div className="a-row-t"><b>{x.name || 'Без имени'} {x.admin ? <i className="st mint">Админ</i> : x.mod ? <i className="st mint">Модератор</i> : null}{x.banned && <i className="st coralb">Заблокирован</i>}{x.trusted && <i className="st sand">Без проверки</i>}</b><small className="a-sel">{x.email || (x.username ? '@' + x.username : 'вход по коду')}</small><small>{x.listings > 0 && `${x.listings} ${plural(x.listings, 'объявление', 'объявления', 'объявлений')} · `}на Kvart с {new Date(x.since).toLocaleDateString('ru-RU')}</small></div>{!x.admin && x.id !== user?.id && <button className="round flatb" aria-label={`Действия: ${x.name}`} onClick={() => { setU(x); setBan(false) }}><IconDotsVertical size={20} /></button>}</article>)}</div>}
    <Sheet open={!!u} onClose={() => setU(null)} title={ban ? 'Заблокировать?' : u?.name || 'Человек'} foot={ban ? <><button className="linkb" onClick={() => setBan(false)}>Отмена</button><Btn onClick={() => act('ban', 'Заблокирован')}>Заблокировать</Btn></> : undefined}>
      {ban ? <p>Его объявления, анкеты и заявки исчезнут с сайта, войти он не сможет.</p> : u && <>
        <button className="li" onClick={() => act(u.mod ? 'unmod' : 'mod', 'Готово')}><IconHomeCheck size={22} /><span>{u.mod ? 'Убрать из модераторов' : 'Сделать модератором'}</span></button>
        <button className="li" onClick={() => act(u.trusted ? 'untrust' : 'trust', 'Готово')}><IconCheck size={22} /><span>{u.trusted ? 'Снова проверять объявления' : 'Публиковать без проверки'}</span></button>
        <button className="li a-red" onClick={() => (u.banned ? act('unban', 'Разблокирован') : setBan(true))}><IconX size={22} /><span>{u.banned ? 'Разблокировать' : 'Заблокировать'}</span></button></>}
    </Sheet></>
}

const M: [string, string][] = [['visitors', 'Посетители'], ['views', 'Смотрели квартиры'], ['contacts', 'Связались'], ['users', 'Регистрации'], ['listings', 'Новые объявления'], ['messages', 'Сообщения']]
function Stat() {
  const [days, setDays] = useState('30')
  const [m, setM] = useState('visitors')
  const { d, err, reload } = useLoad<any>(() => api(`/api/admin/metrics?days=${days}`), [days])
  if (err) return <Failed retry={reload} />
  if (!d) return <Wait />
  const f = d.funnel, pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '0%')
  const total = (k: string) => d.days.reduce((a: number, x: any) => a + x[k], 0)
  return <><Pills v={days} set={setDays} items={[['7', '7 дней'], ['30', '30 дней'], ['90', '90 дней']]} />
    <Card title="По дням"><div className="a-kpis">{M.map(([k, l]) => <button key={k} className={m === k ? 'on' : ''} aria-pressed={m === k} onClick={() => setM(k)}><b>{num(total(k))}</b>{l}</button>)}</div><Bars d={d.days} k={m} /><div className="bars-x"><span>{day(d.days[0].day)}</span><span>максимум за день: {num(Math.max(...d.days.map((x: any) => x[m])))}</span><span>{day(d.days.at(-1).day)}</span></div></Card>
    <div className="a-two"><Card title="Путь посетителя"><div className="funnel">{([['Зашли', f.open, IconEye], ['Искали', f.search, IconSearch], ['Открыли квартиру', f.view, IconHome], ['Связались', f.contact, IconPhone]] as [string, number, Icon][]).map(([l, n]) => <div key={l}><span>{l}</span><i><b style={{ width: f.open ? `${Math.max(1, Math.min(100, (n / f.open) * 100))}%` : 0 }} /></i><em>{num(n)} · {pc(n, f.open)}</em></div>)}</div></Card>
      <Card title="Качество"><div className="a-kv"><IconUsers size={20} /><span>Вернулись за неделю</span><b>{d.new_week_ago ? pc(d.returned, d.new_week_ago) : 'мало данных'}</b></div><div className="a-kv"><IconClock size={20} /><span>Обычная проверка</span><b>{d.moderation_hours == null ? 'мало данных' : `${String(d.moderation_hours).replace('.', ',')} ч`}</b></div></Card></div></>
}

function Src() {
  const { toast } = useStore()
  const { d, err, reload } = useLoad<any>(() => api('/api/admin'), [])
  const [h, setH] = useState('')
  if (err) return <Failed retry={reload} />
  if (!d) return <Wait />
  const live: Record<string, number> = {}
  d.live.forEach((x: any) => { live[x.source] = (live[x.source] || 0) + x.n })
  const all = Object.values(live).reduce((a, b) => a + b, 0) || 1
  return <>
    <Card title="Откуда квартиры">{Object.entries(live).sort((a, b) => b[1] - a[1]).map(([k, n]) => <div className="a-share" key={k}><span>{{ user: 'Kvart', tg: 'Telegram', '4zida': '4zida.rs', cityexpert: 'CityExpert' }[k] || k}</span><i><b style={{ width: `${(n / all) * 100}%` }} /></i><em>{num(n)}</em></div>)}</Card>
    <Card title="Каналы Telegram"><form className="addsrc" onSubmit={(e) => { e.preventDefault(); api('/api/admin/sources', { body: { handle: h } }).then(() => { setH(''); toast('Канал добавлен'); reload() }).catch(() => toast('Такой канал уже есть')) }}><input className="inp" value={h} onChange={(e) => setH(e.target.value)} placeholder="@канал" aria-label="Канал" autoCapitalize="none" /><Btn disabled={h.length < 4}>Добавить</Btn></form>
      {d.sources.map((s: any) => <article className="a-row in" key={s.id}><span className="a-ic"><IconBrandTelegram size={20} /></span><div className="a-row-t"><b>@{s.handle}</b><small>Взято {num(s.taken)}, пропущено {num(s.skipped)}{s.last_run && ` · ${ago(s.last_run)}`}</small>{s.error && <small className="error">{String(s.error).slice(0, 140)}</small>}</div><button className="switch only" role="switch" aria-checked={s.active} aria-label={`@${s.handle}`} onClick={() => api(`/api/admin/sources/${s.id}`, { method: 'PATCH' }).then(reload).catch((e) => toast(errText(e)))}><i /></button></article>)}</Card>
    <Card title="Последние запуски">{d.runs.map((r: any, i: number) => <div className="a-kv" key={i}>{r.error ? <IconAlertTriangle size={20} className="a-warn-i" /> : <IconCircleCheckFilled size={20} className="green" />}<span>{{ tick: 'Обновление', full: 'Полный сбор', photoqa: 'Проверка фото' }[r.job as string] || r.job}{!r.finished && ', идёт'}{r.error && ', с ошибкой'}</span><small>{ago(r.started)}</small></div>)}</Card></>
}

function Cfg() {
  const { toast } = useStore()
  const [v, setV] = useState<Record<string, number>>({})
  const { d, err, reload } = useLoad<any>(async () => { const r = await api('/api/admin/settings'); setV(Object.fromEntries(r.items.map((x: any) => [x.key, x.value]))); return r }, [])
  if (err) return <Failed retry={reload} />
  if (!d) return <Wait />
  const Group = ({ t, x, keys }: { t: string; x: string; keys: string }) => <Card title={t}><p className="soft">{x}</p>{d.items.filter((i: any) => i.key.match(keys)).map((i: any) => <label className="cfg" key={i.key}><span>{i.label.replace(/^Дубли: /, '').replace(/^./, (c: string) => c.toUpperCase())}</span><b>{v[i.key] ?? i.value}</b><input type="range" min={i.min} max={i.max} value={v[i.key] ?? i.value} onChange={(e) => setV((o) => ({ ...o, [i.key]: +e.target.value }))} /></label>)}</Card>
  const dirty = d.items.some((i: any) => v[i.key] !== i.value)
  return <>{Group({ t: 'Дубликаты', x: `Когда два объявления считать одной квартирой. Ваши решения: одинаковые ${d.decisions.same}, разные ${d.decisions.different}.`, keys: '^dup' })}{Group({ t: 'Предупреждения', x: 'Когда показывать модератору пометку на объявлении.', keys: '^(price|short)' })}
    <div className="a-save"><Btn disabled={!dirty} onClick={() => api('/api/admin/settings', { body: { values: v } }).then(() => { toast('Сохранено'); reload() }).catch((e) => toast(errText(e)))}>Сохранить</Btn></div></>
}

const FRESH = { category: '', name: '', about: '', area: '', price: '', phone: '' }
/** For a master who agreed by phone or in a chat: the card is live at once, the link hands it over to him. */
function AddMaster({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useStore()
  const [f, setF] = useState(FRESH)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setF(FRESH); setLink('') } }, [open])
  const ok = f.category && f.name.trim().length > 1 && f.about.trim().length > 19 && f.phone.replace(/\D/g, '').length > 7
  const save = async () => { setBusy(true); try { setLink((await api('/api/admin/masters', { body: f })).link) } catch (e) { toast(errText(e)) } finally { setBusy(false) } }
  const text = `Здравствуйте! Разместили вашу анкету на Kvart, как договорились. По ссылке можно её забрать, поправить или удалить: ${link}`
  const send = async () => { try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Текст скопирован') } } catch { /* closed */ } }
  return <Sheet open={open} onClose={onClose} title={link ? 'Анкета на сайте' : 'Новый мастер'} foot={link ? <Btn onClick={send}><IconShare2 size={20} />Отправить мастеру</Btn> : <Btn busy={busy} disabled={!ok} onClick={save}>Опубликовать</Btn>}>
    {link ? <><p>Отправьте мастеру это сообщение. Он заберёт анкету себе и сможет отвечать в чате. Пока не забрал, люди звонят ему по телефону.</p><p className="a-link">{text}</p></> : <>
      <p className="soft">Добавляйте только тех, кто согласился. Имя и телефон увидят все.</p>
      <div className="chips">{[...CATS, { id: 'other', name: 'Другое' }].map((c) => <button key={c.id} className={`chip ${f.category === c.id ? 'on' : ''}`} onClick={() => setF({ ...f, category: c.id })}>{c.name}</button>)}</div>
      <Field label="Имя"><input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Телефон"><input type="tel" value={f.phone} maxLength={32} placeholder="+381" onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="Что умеет" hint={`${f.about.trim().length} из 20 минимум`}><textarea rows={4} maxLength={1000} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} /></Field>
      <div className="two"><Field label="Районы"><input value={f.area} maxLength={120} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Весь город" /></Field><Field label="Цена"><input value={f.price} maxLength={80} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="от 20 €" /></Field></div></>}
  </Sheet>
}

const KIND: Record<string, string> = { top: 'Первым в поиске', color: 'Цветная карточка' }
function Promo() {
  const { toast } = useStore()
  const { d, err, reload } = useLoad<any>(() => api('/api/admin/promo'), [])
  const { d: st, setD: setSt } = useLoad<any>(() => api('/api/admin/settings'), [])
  const [v, setV] = useState<Record<string, string>>({})
  const [l, setL] = useState('')
  const [ask, setAsk] = useState<any>(null)
  if (err) return <Failed retry={reload} />
  if (!d || !st) return <Wait />
  const val = (k: string) => st.items.find((i: any) => i.key === k)
  const save = (values: Record<string, number>, t = 'Сохранено') => api('/api/admin/settings', { body: { values } }).then((r) => { setSt(r); setV({}); toast(t) }).catch((e) => toast(errText(e)))
  const on = val('promo_on').value >= 1, lid = Number(l.match(/(\d+)\D*$/)?.[1] || 0)
  const gift = (kind: string) => api('/api/admin/promo', { body: { listing: lid, kind } }).then((r) => { toast(`Включено на ${r.days} ${plural(r.days, 'день', 'дня', 'дней')}`); setL(''); reload() }).catch(() => toast('Такого активного объявления нет'))
  const bad = Object.entries(v).some(([k, x]) => !(+x >= val(k).min && +x <= val(k).max))
  return <>
    <Card title="Платное продвижение"><p className="soft">Люди платят звёздами Telegram, звёзды приходят боту. {d.bot ? '' : 'Сначала подключите бота в разделе «Подключения».'}</p>
      <button className="switch" role="switch" aria-checked={on && d.bot} disabled={!d.bot} onClick={() => save({ promo_on: on ? 0 : 1 }, on ? 'Продвижение выключено' : 'Кнопка «Продвинуть» появилась у объявлений')}><span>Продавать продвижение</span><i /></button>
      {['top', 'color'].map((k) => <div className="two" key={k}>{[['stars', 'звёзд'], ['days', 'дней']].map(([p, u]) => { const id = `promo_${k}_${p}`; return <Field key={id} label={`${KIND[k]}, ${u}`} hint={`от ${val(id).min} до ${val(id).max}`}><input inputMode="numeric" value={v[id] ?? val(id).value} onChange={(e) => setV({ ...v, [id]: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field> })}</div>)}
      <Btn disabled={!Object.keys(v).length || bad} onClick={() => save(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, +x])))}>Сохранить</Btn></Card>
    <Card title="Продвинуть бесплатно"><Field label="Ссылка на объявление или его номер"><input value={l} onChange={(e) => setL(e.target.value)} placeholder="/l/123" /></Field><div className="acts"><button className="chip" disabled={!lid} onClick={() => gift('top')}><IconRocket size={17} />Первым в поиске</button><button className="chip" disabled={!lid} onClick={() => gift('color')}>Цветная карточка</button></div></Card>
    <Card title="Заказы">{!d.items.length ? <p className="soft">Пока пусто.</p> : d.items.map((o: any) => <article className="a-row in" key={o.id}><span className="a-ic"><IconRocket size={20} /></span><div className="a-row-t"><b>{KIND[o.kind]}, {o.days} дн. <i className={`st ${o.status === 'refunded' ? 'grey' : 'mint'}`}>{{ paid: `${o.stars} ★`, gift: 'подарок', refunded: 'возврат' }[o.status as string]}</i></b><small>{[o.title || 'объявление удалено', o.by, ago(o.at)].filter(Boolean).join(' · ')}</small></div>{o.status !== 'refunded' && <button className="linkb" onClick={() => setAsk(o)}>{o.status === 'paid' ? 'Вернуть' : 'Снять'}</button>}</article>)}</Card>
    <Sheet open={!!ask} onClose={() => setAsk(null)} title={ask?.status === 'paid' ? 'Вернуть звёзды?' : 'Снять продвижение?'} foot={<><button className="linkb" onClick={() => setAsk(null)}>Отмена</button><Btn onClick={() => api(`/api/admin/promo/${ask.id}/refund`, { method: 'POST' }).then(() => { toast('Готово'); setAsk(null); reload() }).catch((e) => toast(errText(e)))}>{ask?.status === 'paid' ? 'Вернуть' : 'Снять'}</Btn></>}><p>{ask?.status === 'paid' ? `Человек получит обратно ${ask.stars} ★, продвижение закончится.` : 'Объявление вернётся на обычное место.'}</p></Sheet>
  </>
}

type Fd = [name: string, label: string, hint?: string, ph?: string]
const CON: { g: string; t: string; I: Icon; x: string; need: string; how: string[]; f: Fd[] }[] = [
  { g: 'bot', t: 'Бот Telegram', I: IconBrandTelegram, x: 'Вход без пароля, уведомления о квартирах и сообщениях, оплата продвижения', need: 'BOT_TOKEN', how: ['Откройте в Telegram @BotFather и отправьте /newbot', 'Придумайте имя и адрес бота', 'Скопируйте токен из ответа и вставьте сюда'], f: [['BOT_TOKEN', 'Токен бота', undefined, '123456789:AA…']] },
  { g: 'ai', t: 'Перевод и помощь с текстом', I: IconLanguage, x: 'Хороший перевод описаний заранее и точный разбор постов из Telegram', need: 'OPENROUTER_API_KEY', how: ['Зайдите на openrouter.ai и пополните баланс', 'В разделе Keys создайте ключ, лучше с лимитом', 'Вставьте его сюда'], f: [['OPENROUTER_API_KEY', 'Ключ OpenRouter', undefined, 'sk-or-…']] },
  { g: 'mail', t: 'Почта', I: IconMail, x: 'Письма для восстановления пароля', need: 'MAIL_PASS', how: ['Нужен отдельный ящик, например в Gmail', 'Включите в нём двухэтапную проверку', 'Создайте «Пароль приложения» на myaccount.google.com/apppasswords', 'Вставьте его сюда. Обычный пароль от почты не подойдёт'], f: [['MAIL_USER', 'Адрес почты', undefined, 'kvart@gmail.com'], ['MAIL_PASS', 'Пароль приложения'], ['MAIL_HOST', 'Сервер отправки', 'Для Gmail, Яндекса и Mail.ru оставьте пустым']] },
  { g: 'domain', t: 'Свой домен', I: IconWorld, x: 'Короткий адрес вместо цифр. Старый адрес будет вести на новый', need: 'DOMAIN', how: ['Купите домен у любого регистратора', 'Добавьте запись A с адресом 89.208.113.147', 'Впишите домен сюда, потом один раз обновите сайт командой'], f: [['DOMAIN', 'Домен', undefined, 'kvart.rs']] },
  { g: 's3', t: 'Хранилище копий', I: IconCloudUpload, x: 'Копии базы и фотографий вне сервера', need: 'S3_SECRET', how: ['Подойдёт любое S3-хранилище: Backblaze B2, Cloudflare R2, Selectel', 'Создайте закрытую корзину (bucket)', 'Создайте ключ с правом читать и писать только в неё'], f: [['S3_ENDPOINT', 'Адрес', undefined, 's3.eu-central-003.backblazeb2.com'], ['S3_BUCKET', 'Корзина'], ['S3_REGION', 'Регион', 'Для Cloudflare оставьте пустым', 'eu-central-003'], ['S3_KEY', 'Ключ (Key ID)'], ['S3_SECRET', 'Секрет']] },
  { g: 'legal', t: 'Кто ведёт сайт', I: IconFileText, x: 'Имя и почта для политики конфиденциальности. Их увидят все', need: 'LEGAL_EMAIL', how: ['Закон требует, чтобы человек знал, кому писать о своих данных'], f: [['LEGAL_NAME', 'Имя или название'], ['LEGAL_EMAIL', 'Почта для вопросов']] },
]
function Con() {
  const { toast } = useStore()
  const { d, setD, err, reload } = useLoad<any>(() => api('/api/admin/connections'), [])
  const [c, setC] = useState<(typeof CON)[number] | null>(null)
  const [v, setV] = useState<Record<string, string>>({})
  const [bad, setBad] = useState('')
  const [busy, setBusy] = useState('')
  if (err) return <Failed retry={reload} />
  if (!d) return <Wait />
  const open = (x: (typeof CON)[number]) => { setC(x); setV({}); setBad('') }
  const send = async (off = false) => {
    setBusy('s'); setBad('')
    try { setD(await api('/api/admin/connections', { body: { group: c!.g, values: off ? Object.fromEntries(c!.f.map((f) => [f[0], ''])) : v } })); toast(off ? 'Отключено' : c!.g === 'mail' ? 'Подключено. Письмо для проверки уже в ящике' : 'Подключено'); setC(null) } catch (e) { setBad(errText(e)) } finally { setBusy('') }
  }
  const set = (n: string) => d.fields[n].set
  const note: Record<string, string> = { bot: d.bot && `@${d.bot}`, ai: d.untranslated ? `Ждут перевода: ${num(d.untranslated)}` : 'Всё переведено', mail: d.fields.MAIL_USER.value, domain: d.fields.DOMAIN.value && (d.site.endsWith('//' + d.fields.DOMAIN.value) ? d.fields.DOMAIN.value : `${d.fields.DOMAIN.value}: включится после обновления сайта`), s3: d.fields.S3_BUCKET.value, legal: d.fields.LEGAL_EMAIL.value }
  const b = d.backup, old = !b.at || Date.now() - +new Date(b.at) > 36 * 36e5
  return <>
    <div className="a-cons">{CON.map((x) => <button key={x.g} className="a-con" onClick={() => open(x)}><i><x.I size={24} /></i><span><b>{x.t}</b><small>{set(x.need) ? note[x.g] : x.x}</small></span><em className={`st ${set(x.need) ? 'mint' : 'sand'}`}>{set(x.need) ? 'Работает' : 'Подключить'}</em></button>)}</div>
    <Card title="Резервные копии"><div className="a-kv">{old ? <IconAlertTriangle size={20} className="a-warn-i" /> : <IconDatabase size={20} />}<span>{b.at ? `Последняя ${ago(b.at)}` : 'Копий ещё нет'}</span>{b.size > 0 && <small>{b.size > 1e6 ? `${num(b.size / 1e6)} МБ` : `${num(b.size / 1e3)} КБ`}</small>}<b>{b.n}</b></div>
      <p className="soft">Делается каждую ночь и перед каждым обновлением. {b.outside ? 'Копии уходят и во внешнее хранилище.' : 'Сейчас копии лежат на том же сервере. Подключите хранилище, чтобы они пережили и поломку сервера.'}</p>
      <Btn className="soft" busy={busy === 'b'} onClick={async () => { setBusy('b'); try { const r = await api('/api/admin/backup', { method: 'POST' }); setD({ ...d, backup: r }); toast('Копия готова') } catch (e) { toast(errText(e)) } finally { setBusy('') } }}>Сделать копию сейчас</Btn></Card>
    <Sheet open={!!c} onClose={() => setC(null)} title={c?.t || ''} foot={c && <>{set(c.need) && <button className="linkb" onClick={() => send(true)}>Отключить</button>}<Btn busy={busy === 's'} disabled={!Object.values(v).some((x) => x.trim())} onClick={() => send()}>Проверить и сохранить</Btn></>}>
      {c && <form className="form" onSubmit={(e) => { e.preventDefault(); send() }}><ol className="a-how">{c.how.map((h) => <li key={h}>{h}</li>)}</ol>
        {c.f.map(([n, l, h, ph]) => <Field key={n} label={l} hint={h || (d.fields[n].set && d.fields[n].value.startsWith('…') ? `Сейчас ${d.fields[n].value}` : undefined)}><input value={v[n] ?? (d.fields[n].value.startsWith('…') ? '' : d.fields[n].value)} placeholder={ph} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => { setV({ ...v, [n]: e.target.value }); setBad('') }} /></Field>)}
        {bad && <p className="error" role="alert">{bad}</p>}<button hidden /></form>}
    </Sheet>
  </>
}

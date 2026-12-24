import { useState } from 'react'
import { Link } from 'react-router-dom'
import { IconAlertTriangle, IconCheck, IconEyeOff, IconX } from '@tabler/icons-react'
import { api } from '../api'
import { Gallery } from '../Gallery'
import { ago, catName, dealName, district, errText, num, price, roomsName, sum } from '../lib'
import { useStore } from '../store'
import { Btn, Empty, Failed, Photo, Sheet, Top, useLoad, useTitle } from '../ui'

const TABS = [['sum', 'Обзор'], ['queue', 'Объявления'], ['masters', 'Мастера'], ['reqs', 'Заявки'], ['users', 'Люди'], ['stat', 'Метрики'], ['src', 'Сбор'], ['cfg', 'Пороги']]
const WHY = ['Чужие фото или водяные знаки', 'Неверная цена', 'Неверный адрес', 'Мало информации', 'Дубликат', 'Похоже на обман', 'Квартира уже сдана', 'Запрещённый текст']
const REP: Record<string, string> = { scam: 'Обман', gone: 'Уже сдано', price: 'Другая цена', photos: 'Чужие фото', agent: 'Агент', other: 'Другое' }

export default function Admin() {
  useTitle('Админка')
  const { user, ready, setUser, signIn } = useStore()
  const [tab, setTab] = useState('sum')
  const [code, setCode] = useState('')
  const [bad, setBad] = useState('')
  if (!ready) return <main className="page narrow"><Top title="Админка" back="/profile" /><div className="mine sk" /></main>
  if (!user?.mod) return (
    <main className="page narrow"><Top title="Админка" back="/profile" /><form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBad('')
      try { const r = await api('/api/auth/admin', { body: { code } }); if (r.token) await signIn(r.token, r.user); else setUser(r.user) } catch (x) { setBad(errText(x)) }
    }}>
      <p>Введите код администратора. Регистрация не нужна.</p>
      <input className="inp" type="text" value={code} onChange={(e) => { setCode(e.target.value); setBad('') }} placeholder="Код администратора" aria-label="Код администратора" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {bad && <p className="error" role="alert">{bad}</p>}
      <p className="soft">Код сервер показал в конце установки, в строке ADMIN_CODE.</p>
      <Btn disabled={!code.trim()}>Войти в админку</Btn></form></main>)
  return (
    <main className="page adm"><Top title="Админка" back="/profile" />
      <div className="tabs" role="tablist">{TABS.filter(([k]) => user.admin || ['sum', 'queue', 'masters'].includes(k)).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'sum' ? <Sum go={setTab} /> : tab === 'queue' ? <Queue /> : tab === 'masters' ? <Masters /> : tab === 'reqs' ? <Reqs /> : tab === 'users' ? <Users /> : tab === 'stat' ? <Stat /> : tab === 'src' ? <Src /> : <Cfg />}
    </main>
  )
}

function Sum({ go }: { go: (t: string) => void }) {
  const { d, err, reload } = useLoad<any>(() => api('/api/admin/panel'), [])
  if (err) return <Failed retry={reload} />
  if (!d) return <div className="mine sk" />
  const old = d.pending_oldest && Date.now() - +new Date(d.pending_oldest) > 864e5
  const C = ({ n, t, to, hot }: { n: number; t: string; to?: string; hot?: boolean }) => <button className={`stat ${hot && n ? 'hot' : ''}`} onClick={() => to && go(to)} disabled={!to}><b>{num(n)}</b>{t}</button>
  return <><h2>Ждут вас</h2><div className="stats"><C n={d.pending} t="Объявлений на проверке" to="queue" hot /><C n={d.masters_pending} t="Анкет мастеров" to="masters" hot /><C n={d.reports} t="Жалоб" to="queue" hot /></div>
    {old && <p className="error">Самое старое объявление ждёт больше суток ({ago(d.pending_oldest)})</p>}
    <h2>Площадка</h2><div className="stats"><C n={d.live} t="Объявлений в поиске" /><C n={d.new_day} t="Новых за сутки" /><C n={d.own} t="Размещено на Kvart" /><C n={d.users} t="Людей" to="users" /><C n={d.users_week} t="Новых людей за неделю" /><C n={d.messages_day} t="Сообщений за сутки" /><C n={d.masters} t="Мастеров" /><C n={d.requests_open} t="Открытых заявок" to="reqs" /><C n={d.favs} t="В избранном" /></div></>
}

const CHECK = ['Фото этой квартиры, без водяных знаков', 'Цена похожа на цены района', 'Адрес и район совпадают', 'Описание без лишних ссылок и обмана', 'Нет такого же объявления', 'Никому не отказывают из-за национальности']
function Checklist() {
  const [on, setOn] = useState<number[]>([])
  return <details className="chk"><summary>Чек-лист <b>{on.length} из {CHECK.length}</b></summary><div className="checks">{CHECK.map((c, i) => <button key={c} role="checkbox" aria-checked={on.includes(i)} onClick={() => setOn(on.includes(i) ? on.filter((x) => x !== i) : [...on, i])}><i>{on.includes(i) && <IconCheck size={15} stroke={3} />}</i>{c}</button>)}</div></details>
}

const M: [string, string][] = [['visitors', 'Посетители'], ['views', 'Смотрели квартиры'], ['contacts', 'Связались'], ['users', 'Регистрации'], ['listings', 'Новые объявления'], ['messages', 'Сообщения']]
function Stat() {
  const [days, setDays] = useState('30')
  const [m, setM] = useState('visitors')
  const { d, err, reload } = useLoad<any>(() => api(`/api/admin/metrics?days=${days}`), [days])
  if (err) return <Failed retry={reload} />
  if (!d) return <div className="mine sk" />
  const max = Math.max(1, ...d.days.map((x: any) => x[m])), f = d.funnel
  const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '0%')
  const day = (x: string) => new Date(x + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
  return <><div className="tabs">{[['7', '7 дней'], ['30', '30 дней'], ['90', '90 дней']].map(([k, l]) => <button key={k} className={`chip ${days === k ? 'on' : ''}`} onClick={() => setDays(k)}>{l}</button>)}</div>
    <h2>Путь посетителя</h2><div className="funnel">{[['Зашли', f.open], ['Искали', f.search], ['Открыли квартиру', f.view], ['Связались', f.contact]].map(([l, n]) => <div key={l}><span>{l}</span><i><b style={{ width: f.open ? `${Math.max(1, Math.min(100, (n / f.open) * 100))}%` : 0 }} /></i><em>{num(n)} · {pc(n, f.open)}</em></div>)}</div>
    <h2>По дням</h2><div className="tabs">{M.map(([k, l]) => <button key={k} className={`chip ${m === k ? 'on' : ''}`} onClick={() => setM(k)}>{l}</button>)}</div>
    <div className="bars" role="img" aria-label={`${M.find((x) => x[0] === m)![1]} по дням, максимум ${max}`}>{d.days.map((x: any) => <i key={x.day} title={`${day(x.day)}: ${x[m]}`}><b style={{ height: `${(x[m] / max) * 100}%` }} /></i>)}</div>
    <div className="bars-x"><span>{day(d.days[0].day)}</span><span>Всего {num(d.days.reduce((a: number, x: any) => a + x[m], 0))}, максимум за день {num(Math.max(...d.days.map((x: any) => x[m])))}</span><span>{day(d.days.at(-1).day)}</span></div>
    <h2>Качество</h2><div className="stats"><div className="stat"><b>{d.new_week_ago ? pc(d.returned, d.new_week_ago) : 'нет данных'}</b>Вернулись в течение недели</div><div className="stat"><b>{d.moderation_hours == null ? 'нет данных' : `${String(d.moderation_hours).replace('.', ',')} ч`}</b>Обычная проверка объявления</div></div></>
}

function Queue() {
  const { toast } = useStore()
  const [show, setShow] = useState('wait')
  const { d, setD, err, reload } = useLoad<{ items: any[] }>(() => { setD(null); return api(`/api/admin/queue?show=${show}`) }, [show])
  const [no, setNo] = useState<any>(null)
  const [why, setWhy] = useState('')
  const [gal, setGal] = useState<{ p: string[]; i: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (id: number, f: () => Promise<any>, t: string) => { setBusy(true); try { await f(); setD((x) => (x ? { items: x.items.filter((y) => y.id !== id) } : x)); toast(t) } catch (e) { toast(errText(e)) } finally { setBusy(false) } }
  const mod = (x: any, action: string, reason?: string) => run(x.id, () => api(`/api/admin/moderation/${x.id}`, { body: { action, reason } }), action === 'approve' ? 'Опубликовано' : 'Отклонено')
  const rep = (x: any, action: string) => run(x.id, () => api(`/api/admin/reports/${x.id}`, { body: { action } }), action === 'hide' ? 'Скрыто' : 'Жалобы закрыты')
  return <>
    <div className="tabs">{[['wait', 'На проверке'], ['old', 'Ждут больше 12 часов'], ['reports', 'С жалобами'], ['parsed', 'Собранные']].map(([k, l]) => <button key={k} className={`chip ${show === k ? 'on' : ''}`} onClick={() => setShow(k)}>{l}</button>)}</div>
    {err ? <Failed retry={reload} /> : !d ? <div className="mine sk" /> : !d.items.length ? <Empty art="s_bunny" title="Всё разобрано" text="Новые объявления появятся здесь." /> : d.items.map((x) => (
      <article className="mod" key={x.id}>
        <div className="mod-p">{x.photos.map((p: string, i: number) => <button key={p} onClick={() => setGal({ p: x.photos, i })} aria-label={`Фото ${i + 1}`}><Photo src={p} /></button>)}</div>
        {x.warnings.length > 0 && <div className="warn">{x.warnings.map((w: string) => <span key={w}><IconAlertTriangle size={16} />{w}</span>)}</div>}
        <h3><Link to={`/l/${x.id}`}>{dealName(x.deal)}: {roomsName(x.rooms)}, {x.m2} м²</Link></h3>
        <p className="big"><b>{price(x.price)}</b><small>{x.price_m2 ? `${sum(x.price_m2)} за м²` : ''}</small></p>
        <dl><dt>Адрес</dt><dd>{[x.address, district(x.district)].filter(Boolean).join(', ') || 'нет'}</dd><dt>Этаж</dt><dd>{x.floor ?? '?'} из {x.total_floors ?? '?'}</dd><dt>Удобства</dt><dd>{[x.terrace && 'балкон', x.elevator && 'лифт', x.parking && 'парковка', x.ac && 'кондиционер', x.pets && 'можно с питомцем'].filter(Boolean).join(', ') || 'не указаны'}</dd>{x.deposit && <><dt>Залог</dt><dd>{sum(x.deposit)}</dd></>}
          <dt>Контакты</dt><dd>{Object.values(x.contacts || {}).join(', ') || 'нет'}</dd><dt>{x.author ? 'Автор' : 'Источник'}</dt><dd>{x.author ? `${x.author.name}, с ${new Date(x.author.since).toLocaleDateString('ru-RU')}` : <a href={x.url} target="_blank" rel="noreferrer">{x.source_name || x.source}</a>}</dd><dt>Ждёт</dt><dd>{ago(x.waiting_since)}</dd></dl>
        <p className="desc">{x.description}</p>
        {x.reports.map((r: any, i: number) => <p key={i} className="error">{REP[r.reason] || r.reason}{r.text && `: ${r.text}`} · {ago(r.at)}</p>)}
        {x.dups.map((q: any) => <div className="dup" key={q.id}><b>Проверить возможный дубликат</b><div>{[x, q.other].map((o: any, i: number) => <Link key={i} to={`/l/${o.id}`} target="_blank"><Photo src={o.photos[0]} /><strong>{price(o.price)}</strong><small>{o.m2} м² · {[o.address, district(o.district)].filter(Boolean).join(', ')}</small><small>{o.source === 'user' ? 'Kvart' : o.source_name || o.source}</small></Link>)}</div>
          <small className="soft">{[q.hard && 'совпал телефон или адрес', q.photo_dist != null && `фото похожи на ${Math.round((1 - q.photo_dist / 64) * 100)}%`, q.text_sim && `текст на ${Math.round(q.text_sim * 100)}%`].filter(Boolean).join(', ')}</small>
          <div className="acts"><button className="chip" onClick={() => run(x.id, () => api(`/api/admin/dups/${q.id}`, { body: { same: true } }), 'Отклонено как дубликат')}>Одна и та же</button><button className="chip" onClick={async () => { try { await api(`/api/admin/dups/${q.id}`, { body: { same: false } }); setD({ items: d.items.map((y) => (y.id === x.id ? { ...y, dups: y.dups.filter((z: any) => z.id !== q.id) } : y)) }) } catch (e) { toast(errText(e)) } }}>Разные</button></div></div>)}
        {x.status === 'pending' && x.source === 'user' && <Checklist />}
        <div className="acts big">{x.status === 'pending' && x.source === 'user' ? <><Btn className="mint" disabled={busy} onClick={() => mod(x, 'approve')}><IconCheck size={20} />Одобрить</Btn><Btn className="soft" disabled={busy} onClick={() => { setNo(x); setWhy('') }}><IconX size={20} />Отклонить</Btn></>
          : <>{x.reports.length > 0 && <Btn className="soft" disabled={busy} onClick={() => rep(x, 'dismiss')}>Всё в порядке</Btn>}<Btn className="coral" disabled={busy} onClick={() => rep(x, 'hide')}><IconEyeOff size={20} />Скрыть</Btn></>}</div>
      </article>))}
    <Sheet open={!!no} onClose={() => setNo(null)} title="Почему отклоняем?" foot={<Btn busy={busy} disabled={why.trim().length < 3} onClick={() => { mod(no, 'reject', why); setNo(null) }}>Отклонить и сообщить автору</Btn>}>
      <div className="chips">{WHY.map((w) => <button key={w} className={`chip ${why === w ? 'on' : ''}`} onClick={() => setWhy(w)}>{w}</button>)}</div><textarea rows={3} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Или напишите свою причину" aria-label="Причина" /></Sheet>
    {gal && <Gallery photos={gal.p} start={gal.i} onClose={() => setGal(null)} />}
  </>
}

function Masters() {
  const { toast } = useStore()
  const [st, setSt] = useState('pending')
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api(`/api/admin/providers?status=${st}`), [st])
  const act = async (id: number, action: string) => { const reason = action === 'approve' ? undefined : prompt('Причина, её увидит мастер', 'Расскажите подробнее об опыте'); if (reason === null) return; try { await api(`/api/admin/providers/${id}`, { body: { action, reason } }); reload() } catch (e) { toast(errText(e)) } }
  return <><div className="tabs">{[['pending', 'На проверке'], ['active', 'Опубликованы'], ['rejected', 'Отклонены']].map(([k, l]) => <button key={k} className={`chip ${st === k ? 'on' : ''}`} onClick={() => setSt(k)}>{l}</button>)}</div>
    {err ? <Failed retry={reload} /> : d && !d.items.length ? <Empty art="h_re" title="Пусто" /> : d?.items.map((p) => <article className="mod" key={p.id}><h3>{catName(p.category)}: {p.name}</h3><p>{p.about}</p><p className="soft">{[p.area, p.price, p.phone].filter(Boolean).join(' · ')}</p><div className="acts big">{p.status !== 'active' && <Btn className="mint" onClick={() => act(p.id, 'approve')}>Одобрить</Btn>}{p.status !== 'rejected' && <Btn className="soft" onClick={() => act(p.id, 'reject')}>Отклонить</Btn>}</div></article>)}</>
}
function Reqs() {
  const { toast } = useStore()
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api('/api/admin/requests'), [])
  if (err) return <Failed retry={reload} />
  return <>{d && !d.items.length && <Empty art="h_us" title="Заявок пока нет" />}{d?.items.map((r) => <article className="mod" key={r.id}><h3>{catName(r.category)} <small className="soft">{{ open: 'открыта', closed: 'закрыта', hidden: 'скрыта' }[r.status as string]}</small></h3><p>{r.text}</p><p className="soft">{[r.by, r.area, r.when, ago(r.at)].filter(Boolean).join(' · ')}</p>{r.status === 'open' && <div className="acts"><button className="chip" onClick={() => api(`/api/admin/requests/${r.id}/hide`, { method: 'POST' }).then(reload).catch((e) => toast(errText(e)))}>Скрыть</button></div>}</article>)}</>
}
function Users() {
  const { toast } = useStore()
  const [q, setQ] = useState('')
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api(`/api/admin/users?q=${encodeURIComponent(q)}`), [q])
  const act = (id: number, action: string) => { if (action === 'ban' && !confirm('Заблокировать? Объявления и анкеты этого человека исчезнут с сайта.')) return; api(`/api/admin/users/${id}`, { body: { action } }).then(reload).catch((e) => toast(errText(e))) }
  return <><input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Имя, почта или телефон" aria-label="Поиск людей" />{err ? <Failed retry={reload} /> : d?.items.map((u) => <article className="mod" key={u.id}><h3>{u.name || 'Без имени'} {u.admin ? <i className="st mint">Админ</i> : u.mod && <i className="st mint">Модератор</i>}{u.banned && <i className="st coralb">Заблокирован</i>}</h3><p className="soft">{[u.email, u.username && '@' + u.username, `объявлений: ${u.listings}`, ago(u.since)].filter(Boolean).join(' · ')}</p>{!u.admin && <div className="acts"><button className="chip" onClick={() => act(u.id, u.banned ? 'unban' : 'ban')}>{u.banned ? 'Разблокировать' : 'Заблокировать'}</button><button className="chip" onClick={() => act(u.id, u.trusted ? 'untrust' : 'trust')}>{u.trusted ? 'Снова проверять' : 'Публиковать без проверки'}</button><button className="chip" onClick={() => act(u.id, u.mod ? 'unmod' : 'mod')}>{u.mod ? 'Убрать из модераторов' : 'Сделать модератором'}</button></div>}</article>)}</>
}
function Src() {
  const { toast } = useStore()
  const { d, err, reload } = useLoad<any>(() => api('/api/admin'), [])
  const [h, setH] = useState('')
  if (err) return <Failed retry={reload} />
  if (!d) return <div className="mine sk" />
  const live: Record<string, number> = {}
  d.live.forEach((x: any) => { live[x.source] = (live[x.source] || 0) + x.n })
  return <><h2>Сейчас в поиске</h2><div className="stats">{Object.entries(live).map(([k, n]) => <div className="stat" key={k}><b>{num(n)}</b>{{ user: 'Kvart', tg: 'Telegram' }[k] || k}</div>)}</div>
    <h2>Каналы Telegram</h2><form className="addsrc" onSubmit={(e) => { e.preventDefault(); api('/api/admin/sources', { body: { handle: h } }).then(() => { setH(''); reload() }).catch(() => toast('Такой канал уже есть')) }}><input className="inp" value={h} onChange={(e) => setH(e.target.value)} placeholder="@канал" aria-label="Канал" /><Btn disabled={h.length < 4}>Добавить</Btn></form>
    {d.sources.map((s: any) => <article className="mod" key={s.id}><h3>@{s.handle} {!s.active && <i className="st grey">Выключен</i>}</h3><p className="soft">Взято {s.taken}, пропущено {s.skipped}{s.last_run && `, ${ago(s.last_run)}`}</p>{s.error && <p className="error">{String(s.error).slice(0, 140)}</p>}<div className="acts"><button className="chip" onClick={() => api(`/api/admin/sources/${s.id}`, { method: 'PATCH' }).then(reload).catch((e) => toast(errText(e)))}>{s.active ? 'Выключить' : 'Включить'}</button></div></article>)}
    <h2>Последние запуски</h2>{d.runs.map((r: any, i: number) => <p key={i} className={r.error ? 'error' : 'soft'}>{{ tick: 'Обновление', full: 'Полный сбор', photoqa: 'Проверка фото' }[r.job as string] || r.job}: {ago(r.started)}{!r.finished && ', идёт'}{r.error && ', с ошибкой'}</p>)}</>
}
function Cfg() {
  const { toast } = useStore()
  const [v, setV] = useState<Record<string, number>>({})
  const { d, err, reload } = useLoad<any>(async () => { const r = await api('/api/admin/settings'); setV(Object.fromEntries(r.items.map((x: any) => [x.key, x.value]))); return r }, [])
  if (err) return <Failed retry={reload} />
  if (!d) return <div className="mine sk" />
  return <><p className="soft">Меняются сразу, без обновления сайта. Ваши решения по дублям: одинаковые {d.decisions.same}, разные {d.decisions.different}.</p><div className="cardb">{d.items.map((x: any) => <label className="cfg" key={x.key}><span>{x.label}</span><input type="range" min={x.min} max={x.max} value={v[x.key] ?? x.value} onChange={(e) => setV({ ...v, [x.key]: +e.target.value })} /><b>{v[x.key]}</b></label>)}<Btn onClick={() => api('/api/admin/settings', { body: { values: v } }).then(() => toast('Сохранено')).catch((e) => toast(errText(e)))}>Сохранить</Btn></div></>
}

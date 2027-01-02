import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { IconArrowUp, IconBell, IconBellRinging, IconBrandTelegram, IconCheck, IconChevronRight, IconColumns3, IconDeviceMobile, IconDotsVertical, IconEyeOff, IconFileText, IconHeart, IconHome, IconHomePlus, IconLanguage, IconLogin, IconLogout, IconPalette, IconPlus, IconRefresh, IconRocket, IconSearch, IconSettings, IconShield, IconSparkles, IconTool, IconTrash, IconTrendingDown, IconUser } from '@tabler/icons-react'
import { api, setToken, upload, type Card } from '../api'
import { leave, useOver } from '../back'
import { LANGS, lang, setLang } from '../i18n'
import { pushOff, pushOn, pushState, pushSub, useInstall, useWide } from '../device'
import { Seg } from '../Filters'
import { InstallHow } from '../Install'
import { ago, errText, line, num, per, plural, price, spot } from '../lib'
import { useStore } from '../store'
import { Table } from './Compare'
import { Sheet } from '../Sheet'
import { Avatar, Btn, Empty, Failed, Field, FlatCard, FlatSkeleton, Photo, Switch, Top, useLoad, useTitle } from '../ui'

export function Favorites() {
  useTitle('Избранное')
  const wide = useWide()
  const { favs, user, toast, synced } = useStore()
  // on a new device the list waits for the favourites of the account
  const { d, err, reload } = useLoad<{ items: Card[] } | null>(() => (!synced ? Promise.resolve(null) : favs.size ? api('/api/listings/batch', { body: { ids: [...favs].reverse() } }) : Promise.resolve({ items: [] })), [synced])
  const items = d?.items.filter((c) => favs.has(c.id))
  const [tab, setTab] = useState('list')
  const [chosen, setChosen] = useState<number[] | null>(null)
  const [pick, setPick] = useState<number[] | null>(null)
  const ids = (chosen?.filter((x) => favs.has(x)) || []).length > 1 ? chosen!.filter((x) => favs.has(x)) : (items || []).slice(0, 3).map((c) => c.id)
  useOver(!!pick, () => setPick(null))
  const flip = (id: number) => setPick((p) => (p!.includes(id) ? p!.filter((x) => x !== id) : p!.length < 3 ? [...p!, id] : (toast('Можно сравнить до трёх квартир'), p)))
  const done = () => { setChosen(pick); setPick(null); leave(() => { setTab('cmp'); setTimeout(() => document.getElementById('compare')?.scrollIntoView({ behavior: 'smooth' }), 60) }) }
  const many = items && items.length > 1, other = items && items.length > 3
  const compare = () => (other ? (setPick([]), scrollTo(0, 0)) : document.getElementById('compare')?.scrollIntoView({ behavior: 'smooth' }))
  const grid = pick ? <div className="g4 picking">{items!.map((c) => <button key={c.id} type="button" className={`pickc ${pick.includes(c.id) ? 'on' : ''}`} role="checkbox" aria-checked={pick.includes(c.id)} aria-label={`${line(c)}, ${price(c.price)}`} onClick={() => flip(c.id)}><div inert><FlatCard c={c} /></div><i>{pick.includes(c.id) && <IconCheck size={20} stroke={2.4} />}</i></button>)}</div>
    : <div className="g4">{items ? items.map((c) => <FlatCard key={c.id} c={c} />) : [0, 1, 2, 3].map((i) => <FlatSkeleton key={i} />)}</div>
  return (
    <main className="page"><Top title={pick ? 'Выберите 2 или 3' : 'Избранное'} right={pick ? <button className="linkb" onClick={() => setPick(null)}>Отмена</button> : wide && many ? <button className="btn sec" onClick={compare}><IconColumns3 size={20} />Сравнить</button> : null} />
      {err ? <Failed retry={reload} /> : items?.length === 0 ? <Empty icon={IconHeart} title="Избранного пока нет" text="Здесь будут сохранённые квартиры. Нажмите на сердечко в объявлении."><Link to="/search" className="btn drk">Найти квартиру</Link></Empty> : <>
        {!wide && many && !pick && <Seg value={tab} set={setTab} items={[['list', `Квартиры, ${items.length}`], ['cmp', 'Сравнить']]} />}
        {(wide || tab === 'list' || pick || !many) && grid}
        {!user && items && !pick && <p className="soft"><Link to="/login">Войдите</Link>, чтобы избранное сохранилось на всех устройствах</p>}
        {many && !pick && (wide || tab === 'cmp') && <section id="compare">{wide && <><h2>Сравнение</h2><p className="mut">Зелёным отмечено лучшее в строке</p></>}<Table ids={ids} />{other && <button className="btn sec" onClick={() => { setPick([]); scrollTo(0, 0) }}><IconColumns3 size={20} />Сравнить другие</button>}</section>}</>}
      {pick && <div className="pickbar"><Btn disabled={pick.length < 2} onClick={done}>{pick.length < 2 ? 'Отметьте квартиры' : `Сравнить: ${pick.length}`}</Btn></div>}
    </main>
  )
}

/** Desktop: the menu of the account stands on the left of every its page. */
export function Cab({ children }: { children: ReactNode }) {
  const wide = useWide()
  const nav = useNavigate()
  const { pathname: p } = useLocation()
  const { user, badges, signOut } = useStore()
  if (!wide) return <>{children}</>
  const L = ({ to, icon: I, name, n, on }: { to: string; icon: typeof IconHeart; name: string; n?: number; on?: boolean }) => <Link to={to} className={on ?? p === to ? 'on' : ''}><I size={21} stroke={1.6} />{name}{!!n && <em className="count">{n}</em>}</Link>
  return (
    <div className="cab w"><aside>
      {user ? <div className="who-m"><Avatar src={user.avatar} name={user.name} size={46} /><span><b>{user.name}</b><small>Личный кабинет</small></span></div> : <div className="who-m"><span><b>Гость</b><small>Личный кабинет</small></span></div>}
      <nav aria-label="Личный кабинет" className="me">
        {user && <L to="/profile" icon={IconHome} name="Мои объявления" on={p === '/profile' || p === '/my'} />}<L to="/favorites" icon={IconHeart} name="Избранное" />
        {user && <><L to="/notices" icon={IconBell} name="Уведомления" n={badges.notices} /><L to="/searches" icon={IconBellRinging} name="Сохранённые поиски" /><L to="/services/mine" icon={IconTool} name="Мои услуги и заявки" /></>}
        <L to="/settings" icon={IconSettings} name="Настройки" /><L to="/settings#lang" icon={IconLanguage} name={`Язык: ${LANGS.find((l) => l[0] === lang)![1]}`} on={false} />
        {user?.mod && <L to="/admin" icon={IconShield} name="Админка" />}
        {user ? <button onClick={async () => { await signOut(); nav('/') }}><IconLogout size={21} stroke={1.6} />Выйти</button> : <L to="/login" icon={IconLogin} name="Войти" />}
      </nav></aside><div className="cab-b">{children}</div></div>
  )
}

const Row = ({ to, icon: I, name, n, onClick }: { to?: string; icon: typeof IconHeart; name: string; n?: number; onClick?: () => void }) => {
  const b = <><I size={23} stroke={1.6} /><span>{name}</span>{!!n && <em className="count">{n}</em>}<IconChevronRight size={20} /></>
  return to ? <Link to={to}>{b}</Link> : <button type="button" onClick={onClick}>{b}</button>
}
const Guest = () => <Empty icon={IconUser} title="Войдите в Kvart" text="Тогда вы сможете писать хозяевам и размещать объявления."><Link className="btn pri" to="/login">Войти</Link></Empty>
export function Profile() {
  useTitle('Профиль')
  const nav = useNavigate()
  const wide = useWide()
  const { user, ready, badges, signOut } = useStore()
  if (!ready) return <main className="page"><div className="mine sk" /></main>
  if (wide) return <Cab>{user ? <main className="page"><MyHead /><MyList /></main> : <main className="page"><Guest /></main>}</Cab>
  return (
    <main className="page prof"><Top title="Профиль" right={<Link className="ib" aria-label="Настройки" to="/settings"><IconSettings size={23} stroke={1.6} /></Link>} />
      {user ? <><Link to="/settings" className="who-m"><Avatar src={user.avatar} name={user.name} size={56} /><span><b>{user.name}</b><small>{user.email || (user.username ? `@${user.username}` : 'Личный кабинет')}</small></span></Link>
        <section><MyHead /><MyList /></section></> : <Guest />}
      <nav className="ls" aria-label="Кабинет">
        {user && <><Row to="/notices" icon={IconBell} name="Уведомления" n={badges.notices} /><Row to="/searches" icon={IconSearch} name="Сохранённые поиски" /><Row to="/services/mine" icon={IconTool} name="Мои услуги и заявки" /></>}
        <Row to="/services" icon={IconSparkles} name="Услуги мастеров" />
        <Row to="/articles" icon={IconFileText} name="Полезно знать" />
        <Row to="/settings#lang" icon={IconLanguage} name={`Язык: ${LANGS.find((l) => l[0] === lang)![1]}`} />
        <Row to="/settings" icon={IconSettings} name="Настройки" />
        {user?.mod && <Row to="/admin" icon={IconShield} name="Админка" />}
        {user && <Row icon={IconLogout} name="Выйти" onClick={async () => { await signOut(); nav('/') }} />}
      </nav>
    </main>
  )
}

const ST: Record<string, [string, string]> = { active: ['Опубликовано', 'good'], pending: ['На проверке', 'wait'], rejected: ['Нужно исправить', 'bad'], closed: ['Снято', 'off'] }
const MyHead = () => <div className="sech my-h"><h1>Мои объявления</h1><Link to="/post" className="btn pri"><IconPlus size={20} /><span className="only-w">Новое объявление</span><span className="only-p">Новое</span></Link></div>
export function My() {
  useTitle('Мои объявления')
  const wide = useWide()
  return <Cab><main className="page">{wide ? <MyHead /> : <Top title="Мои объявления" back="/profile" right={<Link className="ib" aria-label="Новое объявление" to="/post"><IconPlus size={23} /></Link>} />}<MyList /></main></Cab>
}
function MyList() {
  const wide = useWide()
  const { toast } = useStore()
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api('/api/my/listings'), [])
  const [del, setDel] = useState<any>(null)
  const [up, setUp] = useState<any>(null)
  const [menu, setMenu] = useState<any>(null)
  const { d: offer } = useLoad<{ on: boolean; items: Offer[] }>(() => api('/api/promo'), [])
  useEffect(() => { const f = () => document.visibilityState === 'visible' && reload(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (id: number, a: string, ok: string) => { try { await api(`/api/my/listings/${id}/${a}`, { method: 'POST' }); toast(ok); reload() } catch (e) { toast(errText(e)) } }
  const more = (x: any): [string, typeof IconHeart, () => void][] => [
    ...(x.status === 'active' ? [['Поднять', IconArrowUp, () => act(x.id, 'bump', 'Объявление поднято')], ['Снять с публикации', IconEyeOff, () => act(x.id, 'close', 'Объявление снято')]] as any : []),
    ...(x.status === 'closed' ? [['Вернуть', IconRefresh, () => act(x.id, 'renew', 'Объявление отправлено на проверку')]] as any : []), ['Удалить', IconTrash, () => setDel(x)]]
  const nums = (x: any): [number, string][] => [[x.views || 0, plural(x.views || 0, 'просмотр', 'просмотра', 'просмотров')], [x.contact_clicks || 0, plural(x.contact_clicks || 0, 'звонок', 'звонка', 'звонков')], [x.favs || 0, 'в избранном']]
  const note = (x: any) => <>{(x.top || x.color) && <p className="okl"><IconRocket size={18} />{[x.top && 'Первым в поиске', x.color && 'Цветная карточка'].filter(Boolean).join(', ')}</p>}{x.status === 'rejected' && <p className="error">{x.reject_reason}</p>}{x.status === 'pending' && <p className="mut">Проверяем фото и описание</p>}</>
  const Head = ({ x }: { x: any }) => <><span className={`st ${ST[x.status]?.[1]}`}>{ST[x.status]?.[0]}</span><span className="pr">{price(x.price)}<small> {per(x.deal)}</small></span></>
  return <>
    {err ? <Failed retry={reload} /> : !d ? <div className="mine sk" /> : !d.items.length ? <Empty icon={IconHomePlus} title="Пока нет объявлений" text="Разместите квартиру бесплатно, это займёт пару минут."><Link className="btn drk" to="/post">Разместить</Link></Empty> : wide ? <>
      {d.items.map((x) => <article className="mn" key={x.id}><Link to={`/l/${x.id}`} aria-label="Открыть объявление"><Photo src={x.photos[0]} area={x.district} /></Link><div><Head x={x} /><span>{line(x)}</span><span className="mut">{spot(x)}</span>{x.status !== 'pending' && <p className="nums">{nums(x).map(([v, t]) => <span key={t}><b>{num(v)}</b> {t}</span>)}</p>}{note(x)}
        <div className="acts"><Link className="btn sec sm" to={`/post/${x.id}`}>{x.status === 'rejected' ? 'Исправить' : 'Изменить'}</Link>{x.status === 'active' && offer?.on && <button className="btn sec sm" onClick={() => setUp(x)}>Продвинуть</button>}{more(x).map(([t, , f]) => <button key={t} className="btn sec sm" onClick={f}>{t}</button>)}</div></div></article>)}
      <div className="none"><h3>Как получить больше звонков</h3><p className="mut">Добавьте фото кухни и ванной, укажите этаж, залог и вид отопления.</p></div></>
      : <div className="mn-l">{d.items.map((x) => <article className="mn-p" key={x.id}><Link to={`/l/${x.id}`}><Photo src={x.photos[0]} area={x.district} /><span><Head x={x} /><span className="el">{line(x)}</span><span className="mut el">{spot(x)}</span></span></Link>
        {x.status !== 'pending' && <div className="nums">{nums(x).map(([v, t]) => <span key={t}><b>{num(v)}</b>{t}</span>)}</div>}{note(x)}
        <div className="acts"><Link className="btn sec sm" to={`/post/${x.id}`}>{x.status === 'rejected' ? 'Исправить' : 'Изменить'}</Link>{x.status === 'active' && offer?.on && <button className="btn sec sm" onClick={() => setUp(x)}>Продвинуть</button>}<button className="ib brd" aria-label="Ещё" onClick={() => setMenu(x)}><IconDotsVertical size={21} /></button></div></article>)}</div>}
    <Sheet open={!!menu} onClose={() => setMenu(null)} title="Объявление">{menu && more(menu).map(([t, I, f]) => <button key={t} className="li" onClick={() => { setMenu(null); setTimeout(f, 60) }}><I size={22} stroke={1.6} />{t}</button>)}</Sheet>
    <Promo x={up} offers={offer?.items || []} onClose={() => setUp(null)} />
    <Sheet open={!!del} onClose={() => setDel(null)} title="Удалить объявление?" foot={<><button className="btn sec" onClick={() => setDel(null)}>Оставить</button><Btn onClick={() => { act(del.id, 'delete', 'Удалено'); setDel(null) }}>Удалить</Btn></>}><p>Вернуть его не получится. Если квартира сдана на время, лучше снять её с публикации.</p></Sheet>
  </>
}

interface Offer { kind: 'top' | 'color'; days: number; stars: number }
function Promo({ x, offers, onClose }: { x: any; offers: Offer[]; onClose: () => void }) {
  const { toast } = useStore()
  const [k, setK] = useState('')
  const [url, setUrl] = useState('')
  useEffect(() => { setK(''); setUrl('') }, [x])
  const o = offers.find((y) => y.kind === k)
  // the bill is ready before the tap: a phone opens Telegram only from a real link
  const choose = async (kind: string) => { setK(kind); setUrl(''); try { setUrl((await api('/api/promo', { body: { listing: x.id, kind } })).url) } catch (e) { toast(errText(e)); setK('') } }
  return (
    <Sheet open={!!x} onClose={onClose} title="Продвинуть объявление" foot={o && url ? <a className="btn pri wide" href={url} target="_blank" rel="noreferrer" onClick={onClose}>Оплатить в Telegram</a> : <Btn className="pri wide" disabled busy={!!k}>Выберите вариант</Btn>}>
      <div className="offers">{offers.map((y) => <button key={y.kind} role="radio" aria-checked={k === y.kind} className={k === y.kind ? 'on' : ''} onClick={() => choose(y.kind)}><i>{y.kind === 'top' ? <IconRocket size={24} /> : <IconPalette size={24} />}</i><span><b>{y.kind === 'top' ? 'Первым в поиске' : 'Цветная карточка'}</b><small>{y.kind === 'top' ? 'Стоит выше других и в ленте, и в поиске. С пометкой «Реклама»' : 'Карточка с тёплым фоном и рамкой, её сразу видно'}</small></span><em>{num(y.stars)} ★<small>{y.days} {plural(y.days, 'день', 'дня', 'дней')}</small></em></button>)}</div>
      <p className="soft">Оплата звёздами Telegram. Как только она пройдёт, продвижение включится само. Если срок ещё идёт, новые дни добавятся к нему.</p>
    </Sheet>
  )
}

export function Notices() {
  useTitle('Уведомления')
  const { refreshBadges } = useStore()
  const { d, err, reload } = useLoad<{ items: any[] }>(async () => { const r = await api('/api/notices'); refreshBadges(); return r }, [])
  const ic: Record<string, typeof IconHeart> = { listing: IconHome, price: IconTrendingDown, search: IconBellRinging, service: IconTool, news: IconFileText }
  return (
    <Cab><main className="page narrow"><Top title="Уведомления" back="/profile" />
      {err ? <Failed retry={reload} /> : d && !d.items.length ? <Empty icon={IconBell} title="Всё прочитано" text="Сообщим о новых квартирах, ценах и ответах." /> : d?.items.map((n) => { const I = ic[n.kind] || IconBell; return (
        <Link key={n.id} to={n.link || '#'} className={`note ${n.read ? '' : 'new'}`}><I size={24} stroke={1.5} /><span><b>{n.title}</b>{n.text && <small>{n.text}</small>}<time>{ago(n.at)}</time></span></Link>
      ) })}
    </main></Cab>
  )
}

export function Searches() {
  useTitle('Сохранённые поиски')
  const { toast } = useStore()
  const { d, setD, err, reload } = useLoad<{ items: any[] }>(() => api('/api/searches'), [])
  const act = async (s: any, method: string) => {
    try { await api(`/api/searches/${s.id}`, { method, body: method === 'PATCH' ? { active: !s.active } : undefined }); setD({ items: d!.items.flatMap((x) => (x.id !== s.id ? [x] : method === 'PATCH' ? [{ ...x, active: !x.active }] : [])) }) } catch (e) { toast(errText(e)) }
  }
  return (
    <Cab><main className="page narrow"><Top title="Сохранённые поиски" back="/profile" />
      {err ? <Failed retry={reload} /> : d && !d.items.length ? <Empty icon={IconBellRinging} title="Пока пусто" text="Настройте фильтры в поиске и нажмите «Сохранить поиск». Мы сообщим о новых квартирах."><Link to="/search" className="btn pri">К поиску</Link></Empty> : d?.items.map((s) => (
        <article className="saved" key={s.id}><Link to={`/search?saved=${s.id}`}><b>{s.name}</b><small>{s.new_24h ? `Новых за сутки: ${s.new_24h}` : 'За сутки новых нет'}</small></Link><Switch on={s.active} set={() => act(s, 'PATCH')} label="" /><button className="ib" aria-label="Удалить" onClick={() => act(s, 'DELETE')}><IconTrash size={20} stroke={1.6} /></button></article>
      ))}
    </main></Cab>
  )
}

/** Telegram for an account made with e-mail: flats and messages come there too, and it opens the site without a password. */
function LinkTg() {
  const { user, setUser, toast } = useStore()
  const [w, setW] = useState<{ code: string; url: string } | null>(null)
  useEffect(() => {
    if (!w) return
    const i = setInterval(async () => {
      try { const r = await api(`/api/me/telegram?code=${w.code}`); if (r.user) { setW(null); setUser(r.user); toast('Telegram подключён') } }
      catch (e: any) { if (e.status) { setW(null); toast(e.status === 410 ? 'Ссылка устарела. Попробуйте ещё раз' : errText(e)) } }
    }, 2000)
    return () => clearInterval(i)
  }, [w]) // eslint-disable-line react-hooks/exhaustive-deps
  if (user!.tg) return <section className="cardb tgl"><IconBrandTelegram size={26} /><span><b>Telegram подключён</b><small>Туда приходят новые квартиры и сообщения{user!.username && `, @${user!.username}`}</small></span></section>
  return <section className="cardb tgl"><IconBrandTelegram size={26} /><span><b>Подключить Telegram</b><small>Новые квартиры и сообщения придут туда, а входить можно будет без пароля</small></span>
    {w ? <a className="btn drk" href={w.url} target="_blank" rel="noreferrer">Открыть Telegram</a> : <button className="btn drk" onClick={() => api('/api/auth/start', { method: 'POST' }).then(setW).catch((e) => toast(errText(e)))}>Подключить</button>}
    {w && <p className="soft">Нажмите «Старт» в боте и подтвердите. Эта страница обновится сама.</p>}</section>
}

export function Settings() {
  useTitle('Настройки')
  const nav = useNavigate()
  const { user, setUser, toast, signOut, cur, setCur, bot } = useStore()
  const { hash } = useLocation()
  useEffect(() => { if (hash === '#lang') setTimeout(() => document.getElementById('lang')?.scrollIntoView({ block: 'center' }), 60) }, [hash])
  const inst = useInstall()
  const [how, setHow] = useState(false)
  const [push, setPush] = useState(false)
  const ps = pushState()
  useEffect(() => { pushSub().then((s) => setPush(!!s)).catch(() => {}) }, [])
  const flip = (v: boolean) => (ps === 'install' ? setHow(true) : run('n', async () => { try { if (v) { const ok = await pushOn(); setPush(ok); if (!ok) toast('Телефон не разрешил уведомления') } else { await pushOff(); setPush(false) } } catch { toast('Не получилось включить. Попробуйте ещё раз') } }))
  const [name, setName] = useState(user?.name || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [pw, setPw] = useState({ old: '', new: '' })
  const [busy, setBusy] = useState('')
  const [del, setDel] = useState(false)
  const run = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f() } catch (e) { toast(errText(e)) } finally { setBusy('') } }
  const pref = (k: string, v: boolean) => run('p', async () => { const r = await api('/api/prefs', { body: { prefs: { ...user!.prefs, [k]: v } } }); setUser({ ...user!, prefs: r.prefs }) })
  return (
    <Cab><main className="page narrow"><Top title="Настройки" back="/profile" />
      {user && <>
        <section className="cardb">
          <label className="avaed"><Avatar src={user.avatar} name={user.name} size={84} /><span className="linkb">Сменить фото</span><input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) run('a', async () => { const { url } = await upload(f, () => {}); await api('/api/profile', { body: { avatar: url } }); setUser({ ...user, avatar: url }) }) }} /></label>
          <Field label="Имя"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></Field>
          <Field label="Телефон" hint="Подставим в объявления. Без вашего согласия нигде не показываем"><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={32} placeholder="+381" /></Field>
          <Btn busy={busy === 's'} onClick={() => run('s', async () => { const r = await api('/api/profile', { body: { name, phone } }); setUser({ ...user, name: r.name, phone: r.phone }); toast('Сохранено') })}>Сохранить</Btn>
        </section>
        {bot && <LinkTg />}
        <section className="cardb"><h2>Уведомления</h2>
          {ps !== 'none' && <Switch on={push} set={flip} label="На телефон" text={ps === 'denied' ? 'Запрещены в настройках браузера' : ps === 'install' ? 'Сначала добавьте Kvart на экран «Домой»' : 'Приходят, даже когда Kvart закрыт'} />}
          <Switch on={user.prefs.messages !== false} set={(v) => pref('messages', v)} label="Новые сообщения" />
          <Switch on={user.prefs.searches !== false} set={(v) => pref('searches', v)} label="Новые квартиры по поиску" />
          <Switch on={user.prefs.prices !== false} set={(v) => pref('prices', v)} label="Снижение цены в избранном" />
          <Switch on={user.prefs.services !== false} set={(v) => pref('services', v)} label="Заявки для мастеров" />
        </section>
        {user.email && <form className="cardb" onSubmit={(e) => { e.preventDefault(); run('w', async () => { const r = await api('/api/auth/password', { body: pw }); setToken(r.token); setPw({ old: '', new: '' }); toast('Пароль изменён. На других устройствах нужно войти снова') }) }}><h2>Пароль</h2>
          <Field label="Текущий"><input type="password" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} required /></Field>
          <Field label="Новый" hint="Минимум 8 символов"><input type="password" autoComplete="new-password" value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} required /></Field>
          <Btn className="sec" busy={busy === 'w'}>Сменить пароль</Btn></form>}
      </>}
      <section className="cardb curset" id="lang"><h2>Язык</h2><Seg value={lang} set={(l) => l !== lang && api('/api/me', { body: { lang: l } }).catch(() => {}).finally(() => setLang(l as any))} items={LANGS.map(([l, n]) => [l, n])} /></section>
      <section className="cardb curset"><h2>Валюта</h2><Seg value={cur} set={(c) => setCur(c as any)} items={[['eur', 'Евро, €'], ['rsd', 'Динары, дин']]} /><p className="soft">Цены в динарах считаем по среднему курсу Народного банка Сербии.</p></section>
      {inst.can && <div className="ls"><Row icon={IconDeviceMobile} name="Добавить Kvart на экран" onClick={() => (inst.ios ? setHow(true) : inst.run())} /></div>}
      <InstallHow open={how} onClose={() => setHow(false)} />
      <div className="ls"><Row to="/legal/terms" icon={IconFileText} name="Пользовательское соглашение" /><Row to="/legal/privacy" icon={IconFileText} name="Политика конфиденциальности" /><Row to="/legal/rules" icon={IconFileText} name="Правила размещения" />
        {user && <Row icon={IconTrash} name="Удалить аккаунт" onClick={() => setDel(true)} />}</div>
      <Sheet open={del} onClose={() => setDel(false)} title="Удалить аккаунт?" foot={<><button className="btn sec" onClick={() => setDel(false)}>Отмена</button><Btn busy={busy === 'd'} onClick={() => run('d', async () => { await api('/api/account', { method: 'DELETE' }); setDel(false); leave(async () => { await signOut(); nav('/') }) })}>Удалить навсегда</Btn></>}><p>Исчезнут ваши объявления, переписка, избранное и личные данные. Отменить это нельзя.</p></Sheet>
    </main></Cab>
  )
}

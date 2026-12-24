import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { IconBrandTelegram, IconCheck, IconColumns3, IconLanguage, IconPalette, IconRocket, IconBell, IconBellRinging, IconChevronRight, IconFileText, IconHeart, IconHomePlus, IconLogout, IconPencil, IconSettings, IconShieldHalfFilled, IconTool, IconTrash, IconHomeHeart, IconRefresh, IconEye, IconEyeOff, IconPhone, IconArrowUp } from '@tabler/icons-react'
import { api, setToken, upload, type Card } from '../api'
import { leave, useOver } from '../back'
import { LANGS, lang, setLang } from '../i18n'
import { pushOff, pushOn, pushState, pushSub, useInstall } from '../device'
import { Seg } from '../Filters'
import { InstallHow } from '../Install'
import { ago, dealName, errText, num, per, plural, price, shortTitle } from '../lib'
import { useStore } from '../store'
import { Art, Avatar, Btn, Empty, Failed, Field, FlatCard, FlatSkeleton, Photo, Sheet, Switch, Top, useLoad, useTitle } from '../ui'

export function Favorites() {
  useTitle('Избранное')
  const { favs, user, toast } = useStore()
  const nav = useNavigate()
  const { d, err, reload } = useLoad<{ items: Card[] }>(() => (favs.size ? api('/api/listings/batch', { body: { ids: [...favs].reverse() } }) : Promise.resolve({ items: [] })), [])
  const items = d?.items.filter((c) => favs.has(c.id))
  const [pick, setPick] = useState<number[] | null>(null)
  useOver(!!pick, () => setPick(null))
  const flip = (id: number) => setPick((p) => (p!.includes(id) ? p!.filter((x) => x !== id) : p!.length < 3 ? [...p!, id] : (toast('Можно сравнить до трёх квартир'), p)))
  return (
    <main className="page"><Top title={pick ? 'Выберите 2 или 3' : 'Избранное'} right={!pick && items && items.length > 1 ? <button className="chip" onClick={() => setPick([])}><IconColumns3 size={19} />Сравнить</button> : pick ? <button className="linkb" onClick={() => setPick(null)}>Отмена</button> : null} />
      {err ? <Failed retry={reload} /> : items?.length === 0 ? <Empty art="h_key" title="Здесь будут любимые квартиры" text="Нажмите на сердечко, чтобы не потерять объявление."><Link to="/search" className="btn peach">Смотреть квартиры</Link></Empty>
        : <><div className={`grid ${pick ? 'picking' : ''}`}>{items ? items.map((c, i) => (pick ? <button key={c.id} className={`pickc ${pick.includes(c.id) ? 'on' : ''}`} role="checkbox" aria-checked={pick.includes(c.id)} aria-label={`${shortTitle(c)}, ${price(c.price)}`} onClick={() => flip(c.id)}><div inert><FlatCard c={c} i={i} /></div><i>{pick.includes(c.id) && <IconCheck size={18} stroke={3} />}</i></button> : <FlatCard key={c.id} c={c} i={i} />)) : [0, 1, 2, 3].map((i) => <FlatSkeleton key={i} />)}</div>
          {!user && items && <p className="soft center"><Link to="/login">Войдите</Link>, чтобы избранное сохранилось на всех устройствах</p>}</>}
      {pick && <div className="pickbar"><Btn disabled={pick.length < 2} onClick={() => { const to = `/compare?ids=${pick.join(',')}`; setPick(null); leave(() => nav(to)) }}>{pick.length < 2 ? 'Отметьте квартиры' : `Сравнить: ${pick.length}`}</Btn></div>}
    </main>
  )
}

const Row = ({ to, icon, name, n, onClick }: { to?: string; icon: any; name: string; n?: number; onClick?: () => void }) => {
  const b = <><i>{icon}</i><span>{name}</span>{!!n && <em className="count">{n}</em>}<IconChevronRight size={20} /></>
  return to ? <Link className="li" to={to}>{b}</Link> : <button className="li" onClick={onClick}>{b}</button>
}
export function Profile() {
  useTitle('Профиль')
  const nav = useNavigate()
  const { user, badges, signOut, favs } = useStore()
  return (
    <main className="page narrow"><Top title="Профиль" />
      {user ? <Link to="/settings" className="mecard"><Avatar src={user.avatar} name={user.name} size={68} /><span><b>{user.name}</b><small>{user.email || (user.username ? `@${user.username}` : 'Telegram')}</small></span><IconPencil size={22} /></Link>
        : <div className="mecard guest"><Art n="s_bunny" w={96} className="sway" /><span><b>Привет!</b><small>Войдите, чтобы писать хозяевам и размещать объявления</small><Link className="btn peach" to="/login">Войти</Link></span></div>}
      <Link to="/post" className="btn mint wide"><IconHomePlus size={22} />Разместить объявление</Link>
      <div className="list">
        {user && <Row to="/my" icon={<IconHomeHeart size={22} />} name="Мои объявления" />}
        <Row to="/favorites" icon={<IconHeart size={22} />} name="Избранное" n={favs.size} />
        {user && <><Row to="/notices" icon={<IconBell size={22} />} name="Уведомления" n={badges.notices} /><Row to="/searches" icon={<IconBellRinging size={22} />} name="Сохранённые поиски" /><Row to="/services/mine" icon={<IconTool size={22} />} name="Мои услуги и заявки" /></>}
        <Row to="/settings" icon={<IconSettings size={22} />} name="Настройки" />
        <Row to="/settings#lang" icon={<IconLanguage size={22} />} name={`Язык: ${LANGS.find((l) => l[0] === lang)![1]}`} />
        <Row to="/articles" icon={<IconFileText size={22} />} name="Полезно знать" />
        {user?.mod && <Row to="/admin" icon={<IconShieldHalfFilled size={22} />} name="Админка" />}
        {user && <Row icon={<IconLogout size={22} />} name="Выйти" onClick={async () => { await signOut(); nav('/') }} />}
      </div>
    </main>
  )
}

const ST: Record<string, [string, string]> = { active: ['Опубликовано', 'mint'], pending: ['На проверке', 'sand'], rejected: ['Нужно исправить', 'coralb'], closed: ['Снято', 'grey'] }
export function My() {
  useTitle('Мои объявления')
  const { toast } = useStore()
  const { d, err, reload } = useLoad<{ items: any[] }>(() => api('/api/my/listings'), [])
  const [del, setDel] = useState<any>(null)
  const [up, setUp] = useState<any>(null)
  const { d: offer } = useLoad<{ on: boolean; items: Offer[] }>(() => api('/api/promo'), [])
  useEffect(() => { const f = () => document.visibilityState === 'visible' && reload(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (id: number, a: string, ok: string) => { try { await api(`/api/my/listings/${id}/${a}`, { method: 'POST' }); toast(ok); reload() } catch (e) { toast(errText(e)) } }
  return (
    <main className="page narrow"><Top title="Мои объявления" back="/profile" />
      {err ? <Failed retry={reload} /> : !d ? <div className="mine sk" /> : !d.items.length ? <Empty art="h_house" title="Пока нет объявлений" text="Разместите квартиру бесплатно, это займёт пару минут."><Link className="btn peach" to="/post">Разместить</Link></Empty> : <>
        {d.items.map((x) => (
          <article className="mine" key={x.id}>
            <Link to={`/l/${x.id}`}><Photo src={x.photos[0]} /><span><i className={`st ${ST[x.status]?.[1]}`}>{ST[x.status]?.[0]}</i><b>{price(x.price)}<small>{per(x.deal)}</small></b><small>{dealName(x.deal)} · {shortTitle(x)}</small><small className="stats">{([[IconEye, x.views, ['просмотр', 'просмотра', 'просмотров']], [IconPhone, x.contact_clicks, ['звонок', 'звонка', 'звонков']], [IconHeart, x.favs, ['в избранном', 'в избранном', 'в избранном']]] as [typeof IconEye, number, [string, string, string]][]).map(([I, v, w]) => <span key={w[0]} title={plural(v, ...w)} aria-label={`${num(v)} ${plural(v, ...w)}`}><I size={16} />{num(v)}</span>)}</small></span></Link>
            {(x.top || x.color) && <p className="okl"><IconRocket size={17} />{[x.top && 'Первым в поиске', x.color && 'Цветная карточка'].filter(Boolean).join(', ')}</p>}
            {x.status === 'rejected' && <p className="error">{x.reject_reason}</p>}
            <div className="acts">
              <Link className="chip" to={`/post/${x.id}`}><IconPencil size={17} />{x.status === 'rejected' ? 'Исправить' : 'Изменить'}</Link>
              {x.status === 'active' && <><button className="chip" onClick={() => act(x.id, 'bump', 'Объявление поднято')}><IconArrowUp size={17} />Поднять</button><button className="chip" onClick={() => act(x.id, 'close', 'Объявление снято')}><IconEyeOff size={17} />Снять</button></>}
              {x.status === 'active' && offer?.on && <button className="chip go" onClick={() => setUp(x)}><IconRocket size={17} />Продвинуть</button>}
              {x.status === 'closed' && <button className="chip" onClick={() => act(x.id, 'renew', 'Объявление отправлено на проверку')}><IconRefresh size={17} />Вернуть</button>}
              <button className="chip" aria-label="Удалить" onClick={() => setDel(x)}><IconTrash size={17} /></button>
            </div>
          </article>
        ))}<Link className="btn peach wide" to="/post">Добавить ещё</Link></>}
      <Promo x={up} offers={offer?.items || []} onClose={() => setUp(null)} />
      <Sheet open={!!del} onClose={() => setDel(null)} title="Удалить объявление?" foot={<><button className="linkb" onClick={() => setDel(null)}>Оставить</button><Btn onClick={() => { act(del.id, 'delete', 'Удалено'); setDel(null) }}>Удалить</Btn></>}><p>Вернуть его не получится. Если квартира сдана на время, лучше нажать «Снять».</p></Sheet>
    </main>
  )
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
    <Sheet open={!!x} onClose={onClose} title="Продвинуть объявление" foot={o && url ? <a className="btn peach wide" href={url} target="_blank" rel="noreferrer" onClick={onClose}>Оплатить в Telegram</a> : <Btn className="peach wide" disabled busy={!!k}>Выберите вариант</Btn>}>
      <div className="offers">{offers.map((y) => <button key={y.kind} role="radio" aria-checked={k === y.kind} className={k === y.kind ? 'on' : ''} onClick={() => choose(y.kind)}><i>{y.kind === 'top' ? <IconRocket size={24} /> : <IconPalette size={24} />}</i><span><b>{y.kind === 'top' ? 'Первым в поиске' : 'Цветная карточка'}</b><small>{y.kind === 'top' ? 'Стоит выше других и в ленте, и в поиске. С пометкой «Реклама»' : 'Карточка с тёплым фоном и рамкой, её сразу видно'}</small></span><em>{num(y.stars)} ★<small>{y.days} {plural(y.days, 'день', 'дня', 'дней')}</small></em></button>)}</div>
      <p className="soft">Оплата звёздами Telegram. Как только она пройдёт, продвижение включится само. Если срок ещё идёт, новые дни добавятся к нему.</p>
    </Sheet>
  )
}

export function Notices() {
  useTitle('Уведомления')
  const { refreshBadges } = useStore()
  const { d, err, reload } = useLoad<{ items: any[] }>(async () => { const r = await api('/api/notices'); refreshBadges(); return r }, [])
  const art: Record<string, string> = { listing: 'h_zh', price: 'h_key', search: 'h_house', service: 'h_re', news: 'h_book' }
  return (
    <main className="page narrow"><Top title="Уведомления" back />
      {err ? <Failed retry={reload} /> : d && !d.items.length ? <Empty art="s_bunny" title="Всё прочитано" text="Сообщим о новых квартирах, ценах и ответах." /> : d?.items.map((n) => (
        <Link key={n.id} to={n.link || '#'} className={`note ${n.read ? '' : 'new'}`}><Art n={art[n.kind] || 'h_book'} w={46} /><span><b>{n.title}</b>{n.text && <small>{n.text}</small>}<time>{ago(n.at)}</time></span></Link>
      ))}
    </main>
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
    <main className="page narrow"><Top title="Сохранённые поиски" back="/profile" />
      {err ? <Failed retry={reload} /> : d && !d.items.length ? <Empty art="h_house" title="Пока пусто" text="Настройте фильтры в поиске и нажмите «Сохранить поиск». Мы сообщим о новых квартирах."><Link to="/search" className="btn peach">К поиску</Link></Empty> : d?.items.map((s) => (
        <article className="saved" key={s.id}><Link to={`/search?saved=${s.id}`}><b>{s.name}</b><small>{s.new_24h ? `Новых за сутки: ${s.new_24h}` : 'За сутки новых нет'}</small></Link><Switch on={s.active} set={() => act(s, 'PATCH')} label="" /><button className="round" aria-label="Удалить" onClick={() => act(s, 'DELETE')}><IconTrash size={19} /></button></article>
      ))}
    </main>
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
    {w ? <a className="btn mint" href={w.url} target="_blank" rel="noreferrer">Открыть Telegram</a> : <button className="btn mint" onClick={() => api('/api/auth/start', { method: 'POST' }).then(setW).catch((e) => toast(errText(e)))}>Подключить</button>}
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
    <main className="page narrow"><Top title="Настройки" back="/profile" />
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
          <Btn className="soft" busy={busy === 'w'}>Сменить пароль</Btn></form>}
      </>}
      <section className="cardb curset" id="lang"><h2>Язык</h2><Seg value={lang} set={(l) => l !== lang && api('/api/me', { body: { lang: l } }).catch(() => {}).finally(() => setLang(l as any))} items={LANGS.map(([l, n]) => [l, n])} /></section>
      <section className="cardb curset"><h2>Валюта</h2><Seg value={cur} set={(c) => setCur(c as any)} items={[['eur', 'Евро, €'], ['rsd', 'Динары, дин']]} /><p className="soft">Цены в динарах считаем по среднему курсу Народного банка Сербии.</p></section>
      {inst.can && <div className="list"><Row icon={<Art n="t_home" w={24} />} name="Добавить Kvart на экран" onClick={() => (inst.ios ? setHow(true) : inst.run())} /></div>}
      <InstallHow open={how} onClose={() => setHow(false)} />
      <div className="list"><Row to="/legal/terms" icon={<IconFileText size={22} />} name="Пользовательское соглашение" /><Row to="/legal/privacy" icon={<IconFileText size={22} />} name="Политика конфиденциальности" /><Row to="/legal/rules" icon={<IconFileText size={22} />} name="Правила размещения" />
        {user && <Row icon={<IconTrash size={22} />} name="Удалить аккаунт" onClick={() => setDel(true)} />}</div>
      <Sheet open={del} onClose={() => setDel(false)} title="Удалить аккаунт?" foot={<><button className="linkb" onClick={() => setDel(false)}>Отмена</button><Btn busy={busy === 'd'} onClick={() => run('d', async () => { await api('/api/account', { method: 'DELETE' }); setDel(false); leave(async () => { await signOut(); nav('/') }) })}>Удалить навсегда</Btn></>}><p>Исчезнут ваши объявления, переписка, избранное и личные данные. Отменить это нельзя.</p></Sheet>
    </main>
  )
}

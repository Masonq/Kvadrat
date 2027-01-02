import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { IconLinkOff, IconPhone } from '@tabler/icons-react'
import { api } from '../api'
import { catName, errText } from '../lib'
import { useStore } from '../store'
import { Sheet } from '../Sheet'
import { Avatar, Btn, Empty, Failed, Field, Top, useLoad, useTitle } from '../ui'

/** From the letter: /reset#code */
export function Reset() {
  useTitle('Новый пароль')
  const nav = useNavigate()
  const { signIn, toast } = useStore()
  const [token] = useState(() => location.hash.slice(1))
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { const r = await api('/api/auth/reset', { body: { token, password: pw } }); await signIn(r.token, r.user); toast('Пароль изменён, вы вошли'); nav('/', { replace: true }) } catch (x) { setErr(errText(x)) } finally { setBusy(false) }
  }
  return (
    <main className="page narrow slim"><Top title="Новый пароль" back="/login" />
      {!token ? <Empty icon={IconLinkOff} title="Ссылка неполная" text="Откройте её из письма ещё раз или запросите новую."><Link className="btn pri" to="/login">Ко входу</Link></Empty>
        : <form className="form" onSubmit={send}><Field label="Придумайте пароль" hint="Минимум 8 символов. На других устройствах нужно будет войти снова"><input type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required /></Field>
          {err && <p className="error" role="alert">{err}</p>}<Btn busy={busy} disabled={pw.length < 8}>Сохранить и войти</Btn></form>}
    </main>
  )
}

/** A master takes the card the owner of the site made for him, or removes it. */
export function Claim() {
  useTitle('Анкета мастера')
  const { code } = useParams()
  const nav = useNavigate()
  const { user, need, toast } = useStore()
  const { d: p, err, reload } = useLoad<any>(() => api(`/api/claim/${code}`), [code])
  const [busy, setBusy] = useState(false)
  const [no, setNo] = useState(false)
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f() } catch (e) { toast(errText(e)) } finally { setBusy(false) } }
  const take = () => need(() => run(async () => { await api(`/api/claim/${code}`, { method: 'POST' }); toast('Теперь анкета ваша'); nav('/services/mine', { replace: true }) }))
  if (err) return <main className="page narrow slim"><Top title="Анкета мастера" back="/services" />{(err as any).status === 404 ? <Empty icon={IconLinkOff} title="Ссылка уже не работает" text="Анкету забрали или удалили."><Link className="btn pri" to="/services">К услугам</Link></Empty> : <Failed retry={reload} />}</main>
  return (
    <main className="page narrow slim"><Top title="Это ваша анкета?" back="/services" />
      {!p ? <div className="mine sk" /> : <>
        <p>Мы разместили её на Kvart, чтобы вас находили люди в Белграде. Заберите анкету: сможете менять её, отвечать в чате и получать заявки.</p>
        <article className="card"><div className="who-m"><Avatar src={p.photo} name={p.name} size={64} /><span><b>{p.name}</b><small>{catName(p.category)}{p.area && ` · ${p.area}`}</small>{p.price && <strong>{p.price}</strong>}</span></div><p>{p.about}</p>{p.phone && <small className="soft"><IconPhone size={16} />{p.phone}</small>}</article>
        <Btn busy={busy} onClick={take}>{user ? 'Забрать анкету' : 'Войти и забрать'}</Btn>
        <button className="linkb" onClick={() => setNo(true)}>Удалить её с сайта</button></>}
      <Sheet open={no} onClose={() => setNo(false)} title="Удалить анкету?" foot={<><button className="linkb" onClick={() => setNo(false)}>Оставить</button><Btn busy={busy} onClick={() => run(async () => { await api(`/api/claim/${code}`, { method: 'DELETE' }); setNo(false); reload() })}>Удалить</Btn></>}><p>Имя, телефон и описание исчезнут с сайта сразу.</p></Sheet>
    </main>
  )
}

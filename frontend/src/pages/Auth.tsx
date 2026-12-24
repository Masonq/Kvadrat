import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { IconBrandTelegram } from '@tabler/icons-react'
import { api } from '../api'
import { Seg } from '../Filters'
import { lang } from '../i18n'
import { errText } from '../lib'
import { useStore } from '../store'
import { Art, Btn, Field, Top, useTitle } from '../ui'

// reading the terms must not wipe the form; the password is never kept
let draft = { mode: 'in', email: '', name: '' }

export default function Auth() {
  useTitle('Вход')
  const nav = useNavigate()
  const back = (useLocation().state as { back?: string } | null)?.back || '/profile'
  const { user, signIn, bot, mail, toast } = useStore()
  const [sent, setSent] = useState(false)
  const [mode, setMode] = useState(draft.mode)
  const [f, setF] = useState({ email: draft.email, password: '', name: draft.name, agree: false })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState<{ code: string; url: string } | null>(null)
  const poll = useRef(0)
  useEffect(() => { draft = { mode, email: f.email, name: f.name } }, [mode, f.email, f.name])
  useEffect(() => {
    if (!wait) return
    poll.current = window.setInterval(async () => {
      try { const r = await api(`/api/auth/poll?code=${wait.code}`); if (r.token) { clearInterval(poll.current); await signIn(r.token, r.user); nav(back, { replace: true }) } }
      catch (e: any) { if (e.status) { clearInterval(poll.current); setWait(null); toast('Ссылка устарела. Попробуйте ещё раз') } }
    }, 2000)
    return () => clearInterval(poll.current)
  }, [wait]) // eslint-disable-line react-hooks/exhaustive-deps
  if (user) return <Navigate to={back} replace />
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    if (mode === 'forgot') { try { await api('/api/auth/forgot', { body: { email: f.email, lang } }); setSent(true) } catch (x) { setErr(errText(x)) } finally { setBusy(false) } return }
    try { const r = await api(mode === 'in' ? '/api/auth/login' : '/api/auth/register', { body: { ...f, lang } }); await signIn(r.token, r.user); draft = { mode: 'in', email: '', name: '' }; nav(back, { replace: true }) }
    catch (x) { setErr(errText(x)) } finally { setBusy(false) }
  }
  const tg = async () => { try { const r = await api('/api/auth/start', { method: 'POST' }); setWait(r); window.open(r.url, '_blank') } catch (x) { toast(errText(x)) } }
  if (mode === 'forgot') return (
    <main className="page narrow"><Top title="Новый пароль" back={() => { setMode('in'); setErr(''); setSent(false) }} />
      <Art n="s_bunny" w={150} className="mid sway" />
      {sent ? <div className="sent"><h2>Проверьте почту</h2><p>{`Если аккаунт с адресом ${f.email} есть, письмо уже в пути. Загляните и в «Спам». Ссылка работает один час.`}</p><button className="btn peach wide" onClick={() => { setMode('in'); setSent(false) }}>Вернуться ко входу</button></div>
        : <form className="form" onSubmit={send}><p className="soft">Напишите почту, с которой регистрировались. Пришлём ссылку, по ней вы придумаете новый пароль.</p>
          <Field label="Почта"><input type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
          {err && <p className="error" role="alert">{err}</p>}<Btn busy={busy}>Прислать ссылку</Btn></form>}
    </main>
  )
  return (
    <main className="page narrow">
      <Top title={mode === 'in' ? 'С возвращением' : 'Давайте знакомиться'} back="/" />
      <Art n="s_bunny" w={150} className="mid sway" />
      <Seg value={mode} set={(m) => { setMode(m); setErr('') }} items={[['in', 'Вход'], ['up', 'Регистрация']]} />
      <form className="form" onSubmit={send}>
        {mode === 'up' && <Field label="Как вас зовут"><input autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>}
        <Field label="Почта"><input type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
        <Field label="Пароль" hint={mode === 'up' ? 'Минимум 8 символов' : undefined}><input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
        {mode === 'in' && mail && <button type="button" className="linkb forgot" onClick={() => { setMode('forgot'); setErr('') }}>Забыли пароль?</button>}
        {mode === 'up' && <label className="agree"><input type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} /><span>Я согласен с <Link to="/legal/terms">Пользовательским соглашением</Link> и <Link to="/legal/privacy">Политикой конфиденциальности</Link></span></label>}
        {err && <p className="error" role="alert">{err}</p>}
        <Btn busy={busy} disabled={mode === 'up' && !f.agree}>{mode === 'in' ? 'Войти' : 'Создать аккаунт'}</Btn>
      </form>
      {bot && <><p className="or">или</p><button className="btn mint wide" onClick={tg}><IconBrandTelegram size={22} />{wait ? 'Ждём подтверждения в Telegram...' : 'Войти через Telegram'}</button></>}
    </main>
  )
}

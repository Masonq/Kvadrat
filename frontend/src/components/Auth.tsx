import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconBrandTelegram, IconBuildingEstate, IconCheck, IconHome, IconLoader2, IconSearch, IconShieldCheck } from '@tabler/icons-react'
import { api, type Contacts } from '../api'
import { useStore } from '../store'
import { useT2 } from '../i18n2'
import { Sheet } from './ui'

/** Telegram sign-in explained plainly: no phone, no codes on our side — consent happens inside the official bot. */
export function LoginSheet() {
  const { loginOpen, closeLogin, login, loginPending, user } = useStore()
  const t2 = useT2()
  const legal = t2.login_legal.split(/(\{terms\}|\{privacy\})/)
  return (
    <Sheet open={loginOpen && !user} onClose={closeLogin} title={t2.login_title} className="login-sheet">
      <div className="lg">
        <motion.span className="lg-ic" initial={{ scale: 0.6, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }}>
          <IconBrandTelegram size={34} />
        </motion.span>
        <p className="lg-sub">{t2.login_sub}</p>
        <ul className="lg-safe">
          {[t2.login_safe1, t2.login_safe2, t2.login_safe3].map((s, i) => (
            <motion.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.06 }}>
              <IconShieldCheck size={18} />{s}
            </motion.li>
          ))}
        </ul>
        <button className="btn btn-accent lg-btn" onClick={login}>
          {loginPending ? <><IconLoader2 size={20} className="spin" />{t2.login_wait}</> : <><IconBrandTelegram size={20} />{t2.login_btn}</>}
        </button>
        {loginPending && <button className="lg-again" onClick={login}>{t2.login_again}</button>}
        <p className="lg-legal">
          {legal.map((part, i) => part === '{terms}' ? <Link key={i} to="/terms" onClick={closeLogin}>{t2.terms}</Link>
            : part === '{privacy}' ? <Link key={i} to="/privacy" onClick={closeLogin}>{t2.privacy}</Link> : <span key={i}>{part}</span>)}
        </p>
      </div>
    </Sheet>
  )
}

/** First sign-in: role + contact for clients. Shown once (onboarded flag). */
export function OnboardSheet() {
  const { user, refreshMe } = useStore()
  const t2 = useT2()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const [role, setRole] = useState<'seeker' | 'owner' | 'agent' | null>(null)
  const [name, setName] = useState('')
  const [agency, setAgency] = useState('')
  const [c, setC] = useState<Contacts>({})
  useEffect(() => {
    if (user && !user.onboarded) { setOpen(true); setName(user.name || ''); setC({ telegram: user.username || '' }) }
  }, [user])
  const finish = async (r = role) => {
    await api('/api/profile', { body: { role: r, name, agency: r === 'agent' ? agency : undefined, contacts: r === 'seeker' ? undefined : c, onboarded: true } }).catch(() => {})
    setOpen(false)
    refreshMe()
  }
  const roles = [
    { v: 'seeker' as const, i: IconSearch, t: t2.role_seeker, s: t2.role_seeker_s },
    { v: 'owner' as const, i: IconHome, t: t2.role_owner, s: t2.role_owner_s },
    { v: 'agent' as const, i: IconBuildingEstate, t: t2.role_agent, s: t2.role_agent_s },
  ]
  return (
    <Sheet open={open} onClose={() => finish(role || 'seeker')} title={step === 0 ? t2.ob_title : t2.ob_contacts}>
      <AnimatePresence mode="wait" initial={false}>
        {step === 0 ? (
          <motion.div key="s0" className="ob" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }}>
            <p className="ob-sub">{t2.ob_sub}</p>
            <div className="ob-roles">
              {roles.map((r) => (
                <button key={r.v} className={`ob-role ${role === r.v ? 'on' : ''}`} onClick={() => { setRole(r.v); if (r.v === 'seeker') finish('seeker'); else setTimeout(() => setStep(1), 180) }}>
                  <span className="ob-ic"><r.i size={24} /></span>
                  <span className="ob-txt"><b>{r.t}</b><small>{r.s}</small></span>
                  <span className="ob-check">{role === r.v && <IconCheck size={16} stroke={3} />}</span>
                </button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div key="s1" className="ob" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.25 }}>
            <p className="ob-sub">{t2.ob_contacts_s}</p>
            <div className="ob-form">
              <label><span>{t2.name}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
              {role === 'agent' && <label><span>{t2.agency}</span><input className="input" value={agency} onChange={(e) => setAgency(e.target.value)} /></label>}
              <ContactFields value={c} onChange={setC} />
            </div>
            <div className="ob-actions">
              <button className="btn btn-ghost" onClick={() => setStep(0)}>{t2.back}</button>
              <button className="btn btn-primary" onClick={() => finish()}>{t2.done}</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

export function ContactFields({ value, onChange }: { value: Contacts; onChange: (c: Contacts) => void }) {
  const t2 = useT2()
  const f = (k: keyof Contacts, label: string, ph: string, mode: 'text' | 'tel' = 'text') => (
    <label key={k}><span>{label}</span>
      <input className="input" inputMode={mode === 'tel' ? 'tel' : 'text'} placeholder={ph} value={value[k] || ''}
        onChange={(e) => onChange({ ...value, [k]: e.target.value })} />
    </label>
  )
  return (
    <>
      {f('telegram', 'Telegram', '@username')}
      {f('phone', t2.phone, '+381 6x xxx xxxx', 'tel')}
      {f('whatsapp', 'WhatsApp', '+381…', 'tel')}
      {f('viber', 'Viber', '+381…', 'tel')}
    </>
  )
}

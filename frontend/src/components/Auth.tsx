import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconBrandTelegram, IconBuildingEstate, IconCamera, IconCheck, IconHome, IconLoader2, IconSearch, IconShieldCheck } from '@tabler/icons-react'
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

export async function uploadImage(file: File): Promise<string> {
  const fd = new FormData()
  fd.append('file', file)
  const r = await fetch('/api/upload', { method: 'POST', body: fd, headers: { Authorization: `Bearer ${localStorage.getItem('kv_token') || ''}` } })
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()).url
}

type Prof = { role: 'seeker' | 'owner' | 'agent' | null; name: string | null; agency: string | null; bio: string | null; slug: string | null; avatar: string | null; contacts: Contacts; phone: string | null }

/** Edit name, role, photo, contacts and the public page address. */
export function ProfileEditSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { refreshMe, toast } = useStore()
  const t2 = useT2()
  const [p, setP] = useState<Prof | null>(null)
  const [busy, setBusy] = useState(false)
  const [upl, setUpl] = useState(false)
  useEffect(() => {
    if (!open) return
    api<Prof>('/api/profile').then((x) => setP({ ...x, contacts: { ...x.contacts, phone: x.contacts?.phone || x.phone || '' } })).catch(() => {})
  }, [open])
  const up = (x: Partial<Prof>) => setP((o) => (o ? { ...o, ...x } : o))
  const save = async () => {
    if (!p) return
    setBusy(true)
    try {
      await api('/api/profile', { body: { role: p.role, name: p.name || '', agency: p.agency || '', bio: p.bio || '', slug: p.slug || undefined, avatar: p.avatar || '', contacts: p.contacts } })
      await refreshMe()
      toast(t2.saved)
      onClose()
    } catch { /* */ }
    setBusy(false)
  }
  const pro = p?.role === 'owner' || p?.role === 'agent'
  return (
    <Sheet open={open} onClose={onClose} title={t2.edit_profile} className="pe-sheet"
      footer={<button className="btn btn-primary" style={{ width: '100%' }} onClick={save} disabled={!p || busy}>{busy ? <IconLoader2 size={20} className="spin" /> : t2.save}</button>}>
      {!p ? <div className="pe-load"><IconLoader2 size={26} className="spin" /></div> : (
        <div className="ob-form pe">
          <label className="pe-ava">
            <span className="avatar lg">{p.avatar ? <img src={p.avatar} alt="" /> : (p.name || '?').slice(0, 1).toUpperCase()}</span>
            <span className="pe-ava-btn">{upl ? <IconLoader2 size={18} className="spin" /> : <IconCamera size={18} />}{t2.change_photo}</span>
            <input type="file" accept="image/*" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return
              setUpl(true); try { up({ avatar: await uploadImage(f) }) } catch { /* */ } setUpl(false)
            }} />
          </label>
          <div className="pe-roles">
            <span className="pe-lbl">{t2.role}</span>
            <div className="chips-wrap">
              {([['seeker', t2.role_seeker], ['owner', t2.role_owner], ['agent', t2.role_agent]] as const).map(([v, l]) => (
                <button key={v} type="button" className={`chip ${p.role === v ? 'on' : ''}`} onClick={() => up({ role: v })}>{l}</button>
              ))}
            </div>
          </div>
          <label><span>{t2.name}</span><input className="input" value={p.name || ''} onChange={(e) => up({ name: e.target.value })} /></label>
          {p.role === 'agent' && <label><span>{t2.agency}</span><input className="input" value={p.agency || ''} onChange={(e) => up({ agency: e.target.value })} /></label>}
          {pro && <>
            <label><span>{t2.bio}</span><textarea className="input" rows={3} placeholder={t2.bio_ph} value={p.bio || ''} onChange={(e) => up({ bio: e.target.value })} /></label>
            <label><span>{t2.page_link}</span>
              <div className="pe-slug"><em>kvadrat…/a/</em><input className="input" value={p.slug || ''} onChange={(e) => up({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></div>
            </label>
            <ContactFields value={p.contacts || {}} onChange={(c) => up({ contacts: c })} />
          </>}
        </div>
      )}
    </Sheet>
  )
}

/** Shown on pages that need an account when the visitor is not signed in. */
export function LoginGate({ title, sub }: { title: string; sub?: string }) {
  const { askLogin } = useStore()
  const t2 = useT2()
  return (
    <motion.div className="gate" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <span className="lg-ic"><IconBrandTelegram size={32} /></span>
      <h2>{title}</h2>
      <p className="muted">{sub || t2.login_cta_s}</p>
      <button className="btn btn-accent" onClick={() => askLogin()}><IconBrandTelegram size={20} />{t2.login_btn}</button>
    </motion.div>
  )
}

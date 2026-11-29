import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import {
  IconBrandInstagram, IconBrandTelegram, IconCheck, IconCode, IconCopy, IconLink, IconLoader2, IconRosetteDiscountCheck, IconTrash, IconUserPlus, IconWorld, IconId,
} from '@tabler/icons-react'
import { api } from '../api'
import { useStore } from '../store'
import { f2, useT2 } from '../i18n2'
import { LoginGate } from '../components/Auth'

type P = {
  partner: boolean; bot: string; site: string; host: string; invited: number; ref_url: string; page_url: string | null
  links: { id: number; kind: string; url: string; status: string }[]
  channels: { id: number; title: string; username: string | null; active: boolean; posts: number }[]
}

export default function Partner() {
  const { user, askLogin, toast } = useStore()
  const t2 = useT2()
  const [p, setP] = useState<P | null>(null)
  const [ch, setCh] = useState('')
  const [kind, setKind] = useState<'telegram' | 'site' | 'instagram'>('telegram')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => { if (user) api<P>('/api/partner').then(setP).catch(() => {}); else askLogin() }, [user]) // eslint-disable-line react-hooks/exhaustive-deps
  const copy = (s: string) => { navigator.clipboard?.writeText(s).then(() => toast(t2.copied)).catch(() => {}) }
  if (!user) return <div className="page partner"><LoginGate title={t2.pr_title} sub={t2.pr_sub} /></div>
  if (!p) return <div className="page partner"><div className="skeleton" style={{ height: 200, borderRadius: 24 }} /></div>
  const page = p.page_url || p.site
  const bio = `🏠 ${page}`
  const widget = p.page_url ? `<script src="${p.site}/embed/${p.page_url.split('/a/')[1]}.js"></script>` : ''

  const addChannel = async () => {
    setBusy('ch')
    try { setP(await api<P>('/api/partner/channel', { body: { handle: ch } })); setCh('') } catch (e: any) {
      toast(e?.status === 409 ? t2.ch_err_bot : e?.status === 403 ? t2.ch_err_owner : t2.ch_err_404)
    }
    setBusy('')
  }
  const addLink = async () => {
    setBusy('link')
    try { setP(await api<P>('/api/partner/links', { body: { kind, url } })); setUrl('') } catch { /* */ }
    setBusy('')
  }
  const stLabel: Record<string, string> = { ok: t2.link_ok, missing: t2.link_missing, review: t2.link_review, pending: t2.link_pending }

  return (
    <div className="page partner">
      <motion.div className={`pr-hero ${p.partner ? 'on' : ''}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
        <span className="pr-badge"><IconRosetteDiscountCheck size={30} /></span>
        <div>
          <h1>{t2.pr_title}</h1>
          <p>{t2.pr_sub}</p>
          <b className="pr-status">{p.partner ? t2.pr_status_on : t2.pr_status_off}</b>
          <p className="pr-perks">{t2.pr_perks}</p>
        </div>
      </motion.div>

      <Way i={IconBrandTelegram} title={t2.pr_way1} sub={t2.pr_way1_s} hot>
        <p className="small muted">{t2.pr_way1_steps.replace('{bot}', p.bot)}</p>
        {p.channels.map((c) => (
          <div key={c.id} className="pr-row">
            <IconCheck size={16} className="ok" /><b>{c.title}</b><span className="dim">{c.username ? '@' + c.username : ''} · {c.posts}</span>
            <button className="icon-btn sm" onClick={() => api<P>(`/api/partner/channel/${c.id}`, { method: 'DELETE' }).then(setP)} aria-label="remove"><IconTrash size={15} /></button>
          </div>
        ))}
        <div className="pr-input">
          <input className="input" placeholder={t2.channel_ph} value={ch} onChange={(e) => setCh(e.target.value)} />
          <button className="btn btn-primary" disabled={!ch || busy === 'ch'} onClick={addChannel}>{busy === 'ch' ? <IconLoader2 size={18} className="spin" /> : t2.connect}</button>
        </div>
      </Way>

      <Way i={IconLink} title={t2.pr_way2} sub={t2.pr_way2_s}>
        <div className="pr-copy" onClick={() => copy(bio)}><span>{t2.ready_text}</span><code>{bio}</code><IconCopy size={16} /></div>
        {p.links.map((l) => (
          <div key={l.id} className="pr-row">
            {l.kind === 'instagram' ? <IconBrandInstagram size={16} /> : l.kind === 'site' ? <IconWorld size={16} /> : <IconBrandTelegram size={16} />}
            <b className="ell">{l.url}</b><span className={`pr-st ${l.status}`}>{stLabel[l.status] || l.status}</span>
            {l.status !== 'review' && <button className="chip sm" onClick={() => api<P>(`/api/partner/links/${l.id}/check`, { method: 'POST' }).then(setP)}>{t2.check}</button>}
            <button className="icon-btn sm" onClick={() => api<P>(`/api/partner/links/${l.id}`, { method: 'DELETE' }).then(setP)} aria-label="remove"><IconTrash size={15} /></button>
          </div>
        ))}
        <div className="chips-wrap">
          {([['telegram', t2.link_kind_tg], ['site', t2.link_kind_site], ['instagram', t2.link_kind_ig]] as const).map(([k, l]) => (
            <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
        <div className="pr-input">
          <input className="input" placeholder={kind === 'telegram' ? 't.me/…' : kind === 'site' ? 'https://…' : 'instagram.com/…'} value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn btn-primary" disabled={!url || busy === 'link'} onClick={addLink}>{busy === 'link' ? <IconLoader2 size={18} className="spin" /> : t2.check}</button>
        </div>
      </Way>

      {p.page_url && (
        <Way i={IconId} title={t2.pr_way3} sub={t2.pr_way3_s}>
          <div className="pr-copy" onClick={() => copy(p.page_url!)}><code>{p.page_url}</code><IconCopy size={16} /></div>
        </Way>
      )}
      {widget && (
        <Way i={IconCode} title={t2.pr_way4} sub={t2.pr_way4_s}>
          <div className="pr-copy" onClick={() => copy(widget)}><code>{widget}</code><IconCopy size={16} /></div>
        </Way>
      )}
      <Way i={IconUserPlus} title={t2.pr_way5} sub={t2.pr_way5_s}>
        <div className="pr-copy" onClick={() => copy(p.ref_url)}><code>{p.ref_url}</code><IconCopy size={16} /></div>
        <p className="small muted">{f2(t2.invited, p.invited)}</p>
      </Way>
    </div>
  )
}

function Way({ i: I, title, sub, children, hot }: { i: any; title: string; sub: string; children: React.ReactNode; hot?: boolean }) {
  return (
    <motion.section className={`pr-way ${hot ? 'hot' : ''}`} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 0.4 }}>
      <div className="pr-way-h"><span className="pr-way-ic"><I size={20} /></span><div><h3>{title}</h3><p>{sub}</p></div></div>
      <div className="pr-way-b">{children}</div>
    </motion.section>
  )
}

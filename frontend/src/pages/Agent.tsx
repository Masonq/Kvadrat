import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconBrandTelegram, IconBrandWhatsapp, IconPhone, IconRosetteDiscountCheck } from '@tabler/icons-react'
import { api, type Card, type Contacts, type Owner } from '../api'
import { useStore } from '../store'
import { setNextSrc } from '../track'
import { f2, useT2 } from '../i18n2'
import { ListingCard } from '../components/ListingCard'
import { openExternal } from '../tg'

type A = Owner & { bio: string | null; contacts: Contacts; since: string; count: number }

/** Public page of an owner/agency — the link partners put in their bio. */
export default function Agent() {
  const { slug } = useParams()
  const { lang } = useStore()
  const t2 = useT2()
  const [d, setD] = useState<{ agent: A; items: Card[] } | null>(null)
  const [nf, setNf] = useState(false)
  const embed = new URLSearchParams(location.search).has('embed')
  useEffect(() => { setNf(false); api<{ agent: A; items: Card[] }>(`/api/agents/${slug}`).then(setD).catch(() => { setD(null); setNf(true) }) }, [slug])
  useEffect(() => {
    if (!embed) return
    document.documentElement.classList.add('embed-mode')
    return () => document.documentElement.classList.remove('embed-mode')
  }, [embed])
  if (nf) return <div className="page agent"><div className="gate"><h2>404</h2><p className="muted">—</p></div></div>
  if (!d) return <div className="page agent"><div className="skeleton" style={{ height: 180, borderRadius: 24 }} /></div>
  const a = d.agent
  const c = a.contacts || {}
  const since = new Date(a.since).toLocaleDateString(lang === 'sr' ? 'sr-Latn' : lang, { month: '2-digit', year: 'numeric' })
  return (
    <div className={`page agent ${embed ? 'embed' : ''}`}>
      {!embed && (
        <motion.header className="ag-head" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
          <span className="avatar lg">{a.avatar ? <img src={a.avatar} alt="" /> : (a.agency || a.name || '?').slice(0, 1).toUpperCase()}</span>
          <div className="ag-txt">
            <h1>{a.agency || a.name}{a.partner && <IconRosetteDiscountCheck size={22} className="ag-badge" />}</h1>
            <p className="muted">{f2(t2.ag_listings, d.items.length)} · {f2(t2.ag_since, since)}</p>
            {a.bio && <p className="ag-bio">{a.bio}</p>}
            <div className="ag-contacts">
              {c.telegram && <button className="btn btn-primary btn-sm" onClick={() => openExternal(/^https?:/.test(c.telegram!) ? c.telegram! : `https://t.me/${c.telegram!.replace(/^@/, '').replace(/^t\.me\//, '')}`)}><IconBrandTelegram size={17} />Telegram</button>}
              {c.whatsapp && <button className="btn btn-ghost btn-sm" onClick={() => openExternal(`https://wa.me/${(c.whatsapp || '').replace(/\D/g, '')}`)}><IconBrandWhatsapp size={17} />WhatsApp</button>}
              {c.phone && <a className="btn btn-ghost btn-sm" href={`tel:${c.phone}`}><IconPhone size={17} />{t2.call}</a>}
            </div>
          </div>
        </motion.header>
      )}
      <div className="grid ag-grid" onClickCapture={(e) => {
        if (!embed) { setNextSrc('agent'); return }
        // inside a partner's website: open the flat in a new tab instead of navigating the iframe
        const a = (e.target as HTMLElement).closest('a')
        if (a && a.getAttribute('href')?.startsWith('/l/')) { e.preventDefault(); e.stopPropagation(); window.open(`${a.getAttribute('href')}?src=widget`, '_blank', 'noopener') }
      }}>
        {d.items.map((x, i) => (
          <motion.div key={x.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.04 } }}>
            <ListingCard c={x} />
          </motion.div>
        ))}
      </div>
      {embed && <a className="ag-powered" href={location.origin} target="_blank" rel="noopener">Kvadrat</a>}
    </div>
  )
}

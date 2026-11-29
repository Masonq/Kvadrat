import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconPlus } from '@tabler/icons-react'
import { api, emptyFilters, filtersToQuery, type City, type Deal } from '../api'
import { useStore } from '../store'
import { Seg } from '../components/ui'
import { SplitWords, useReveal } from '../motion'
import { Footer } from '../components/Chrome'
import { num } from '../format'

interface D { name: string; count: number; median_m2: number | null; median_price: number }

export function Districts() {
  const { t, city, setCity } = useStore()
  const nav = useNavigate()
  const [deal, setDeal] = useState<Deal>('rent')
  const [rows, setRows] = useState<D[] | null>(null)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setRows(null)
    api<{ districts: D[] }>(`/api/home?city=${city}&deal=${deal}`).then((r) => setRows(r.districts)).catch(() => setRows([]))
  }, [city, deal])
  useReveal(root, [rows])
  const max = Math.max(1, ...(rows || []).map((r) => (deal === 'daily' ? r.median_price : r.median_m2 || 0)))
  return (
    <div className="page" ref={root}>
      <section className="page-hero">
        <div className="wrap">
          <SplitWords as="h1" text={t.districts_title} immediate />
          <p>{t.districts_sub}</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 24 }}>
            <Seg id="dd" value={deal} onChange={setDeal} options={[{ v: 'rent', label: t.deal_rent }, { v: 'daily', label: t.deal_daily }, { v: 'sale', label: t.deal_sale }]} />
            <Seg id="dc" value={city} onChange={(c: City) => setCity(c)} options={[{ v: 'beograd', label: t.city_beograd }, { v: 'novi-sad', label: t.city_novi_sad }]} />
          </div>
        </div>
      </section>
      <div className="wrap" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>{t.districts}</th><th className="r">{t.listings}</th><th className="r">{deal === 'daily' ? t.median_price : t.per_m2}</th><th className="mob-hide" style={{ width: '30%' }} /><th className="r mob-hide">{t.median_price}</th></tr></thead>
          <tbody>
            {(rows || []).map((r) => {
              const v = deal === 'daily' ? r.median_price : r.median_m2 || 0
              return (
                <tr key={r.name} data-reveal onClick={() => nav(`/search?${filtersToQuery({ ...emptyFilters(deal, city), districts: [r.name] })}`)}>
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td className="r tnum muted">{r.count}</td>
                  <td className="r tnum">€ {num(v)}</td>
                  <td className="mob-hide"><div className="bar"><i style={{ width: `${(v / max) * 100}%` }} /></div></td>
                  <td className="r tnum muted mob-hide">€ {num(r.median_price)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Footer />
    </div>
  )
}

export function Faq() {
  const { t } = useStore()
  const [open, setOpen] = useState<number | null>(0)
  return (
    <div className="page">
      <section className="page-hero"><div className="wrap"><SplitWords as="h1" text={t.faq_title} immediate /></div></section>
      <div className="wrap" style={{ maxWidth: 900 }}>
        {t.faq.map(([q, a], i) => (
          <div className="faq-item" key={i}>
            <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
              {q}
              <motion.span animate={{ rotate: open === i ? 45 : 0 }} style={{ display: 'grid' }}><IconPlus size={22} /></motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open === i && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} style={{ overflow: 'hidden' }}>
                  <p>{a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
      <Footer />
    </div>
  )
}

interface AdminData {
  sources: { id: number; handle: string; title: string; city: string; deal: string; active: boolean; taken: number; skipped: number; last_run: string; error: string }[]
  runs: { job: string; started: string; finished: string; error: string }[]
  live: { source: string; city: string; deal: string; n: number }[]
  users: number; searches: number
  ai?: any
}

function Moderation() {
  const [m, setM] = useState<{ items: any[]; links: { id: number; user_id: number; kind: string; url: string }[] } | null>(null)
  const [why, setWhy] = useState<Record<number, string>>({})
  const load = () => api<any>('/api/admin/moderation').then(setM).catch(() => {})
  useEffect(() => { load() }, [])
  const act = async (id: number, action: string) => {
    setM((x) => (x ? { ...x, items: x.items.filter((i) => i.id !== id) } : x))
    await api(`/api/admin/moderation/${id}`, { body: { action, reason: why[id] || '' } }).catch(() => {})
    load()
  }
  const link = async (id: number, action: string) => {
    setM((x) => (x ? { ...x, links: x.links.filter((i) => i.id !== id) } : x))
    await api(`/api/admin/links/${id}`, { body: { action } }).catch(() => {})
  }
  if (!m) return null
  return (
    <div className="pcard">
      <h3 className="ph">Moderation · {m.items.length}</h3>
      {m.items.length === 0 && <p className="muted" style={{ fontSize: 14 }}>—</p>}
      {m.items.map((x) => (
        <div key={x.id} className="mod-item">
          <div className="mod-ph">{(x.photos || []).slice(0, 6).map((u: string) => <img key={u} src={u} alt="" loading="lazy" />)}</div>
          <b className="tnum">€ {x.price} · {x.rooms ?? '–'} · {x.m2 ?? '–'} m² · {x.district || x.city} · {x.deal}</b>
          <span className="muted">{x.address} · {x.owner?.name || x.owner?.username} {x.owner?.partner ? '★' : ''}</span>
          <p className="mod-desc">{x.description}</p>
          <span className="muted">{Object.entries(x.contacts || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ')}</span>
          <input className="input" placeholder="Reason" value={why[x.id] || ''} onChange={(e) => setWhy({ ...why, [x.id]: e.target.value })} />
          <div className="mod-act">
            <button className="btn btn-primary btn-sm" onClick={() => act(x.id, 'approve')}>Approve</button>
            <button className="btn btn-ghost btn-sm" onClick={() => act(x.id, 'reject')}>Reject</button>
            <button className="btn btn-ghost btn-sm dim" onClick={() => act(x.id, 'ban')}>Ban</button>
            <a className="btn btn-ghost btn-sm" href={`/l/${x.id}`} target="_blank" rel="noreferrer">Open</a>
          </div>
        </div>
      ))}
      {m.links.length > 0 && <h3 className="ph">Partner links · {m.links.length}</h3>}
      {m.links.map((l) => (
        <div key={l.id} className="prow">
          <div className="grow"><b>{l.kind} · user {l.user_id}</b><a href={l.url} target="_blank" rel="noreferrer" className="muted">{l.url}</a></div>
          <button className="btn btn-primary btn-sm" onClick={() => link(l.id, 'approve')}>OK</button>
          <button className="btn btn-ghost btn-sm" onClick={() => link(l.id, 'reject')}>✕</button>
        </div>
      ))}
    </div>
  )
}

function Reports() {
  const [g, setG] = useState<any[] | null>(null)
  const load = () => api<{ groups: any[] }>('/api/admin/reports').then((r) => setG(r.groups)).catch(() => {})
  useEffect(() => { load() }, [])
  const act = async (lid: number, action: string) => {
    setG((x) => (x || []).filter((y) => y.listing.id !== lid))
    await api(`/api/admin/reports/${lid}`, { body: { action } }).catch(() => {})
  }
  const lbl: Record<string, string> = { scam: 'Prevara', gone: 'Izdat/prodat', price: 'Cena', photos: 'Slike', agent: 'Agencija', other: 'Drugo' }
  if (!g) return null
  return (
    <div className="pcard">
      <h3 className="ph">Reports · {g.length}</h3>
      {g.length === 0 && <p className="muted" style={{ fontSize: 14 }}>—</p>}
      {g.map((x) => (
        <div key={x.listing.id} className="mod-item">
          <b>{x.listing.title || x.listing.district} · € {x.listing.price} · {x.listing.source}{x.listing.hidden_reason === 'reports' ? ' · скрыто' : ''}</b>
          {x.items.map((r: any) => <span key={r.id} className="muted">• {lbl[r.reason] || r.reason}{r.text ? ` — ${r.text}` : ''}</span>)}
          <div className="mod-act">
            <a className="btn btn-ghost btn-sm" href={`/l/${x.listing.id}`} target="_blank" rel="noreferrer">Open</a>
            <button className="btn btn-primary btn-sm" onClick={() => act(x.listing.id, 'hide')}>Hide</button>
            <button className="btn btn-ghost btn-sm" onClick={() => act(x.listing.id, 'dismiss')}>Dismiss</button>
          </div>
        </div>
      ))}
    </div>
  )
}

export function Admin() {
  const [d, setD] = useState<AdminData | null>(null)
  const [h, setH] = useState('')
  const [denied, setDenied] = useState(false)
  const load = () => api<AdminData>('/api/admin').then(setD).catch(() => setDenied(true))
  useEffect(() => { load() }, [])
  if (denied) return <div className="page"><div className="gate"><h2>403</h2></div></div>
  if (!d) return <div className="page page-hero wrap"><div className="skeleton" style={{ height: 200 }} /></div>
  return (
    <div className="page">
      <section className="page-hero"><div className="wrap"><h1 style={{ fontSize: 44 }}>Admin</h1>
        <p>users {d.users} · searches {d.searches}</p></div></section>
      <div className="wrap" style={{ display: 'grid', gap: 28 }}>
        <Moderation />
        <Reports />
        {d.ai && (
          <div className="pcard">
            <h3 className="ph">AI / перевод</h3>
            <div className="prow"><div className="grow"><b>OpenRouter</b>
              <span>{!d.ai.key ? 'нет ключа' : d.ai.http && d.ai.http !== 200 ? `ключ не работает (${d.ai.http})` : `потрачено $${d.ai.usage ?? '?'} · лимит ${d.ai.limit ?? '∞'} · осталось ${d.ai.limit_remaining ?? '∞'} · ${d.ai.model}`}</span></div></div>
            {Object.entries(d.ai.status || {}).map(([k, v]: [string, any]) => (
              <div className="prow" key={k}><div className="grow"><b>{k}</b><span>{v == null ? 'ещё не вызывался' : v.ok ? 'работает' : `ошибка ${v.code ?? ''} ${v.msg ?? ''}`}</span></div></div>
            ))}
          </div>
        )}
        <div className="pcard">
          <h3 className="ph">Live</h3>
          {d.live.map((l) => <div className="prow" key={`${l.source}${l.city}${l.deal}`}><div className="grow"><b>{l.source} · {l.city} · {l.deal}</b></div><span className="tnum">{l.n}</span></div>)}
        </div>
        <div className="pcard">
          <h3 className="ph">Telegram</h3>
          <form style={{ display: 'flex', gap: 8, marginBottom: 10 }} onSubmit={async (e) => { e.preventDefault(); await api('/api/admin/sources', { body: { handle: h } }).catch(() => {}); setH(''); load() }}>
            <input className="input" value={h} onChange={(e) => setH(e.target.value)} placeholder="@channel / t.me/…" />
            <button className="btn btn-primary">+</button>
          </form>
          {d.sources.map((s) => (
            <div className="prow" key={s.id}>
              <div className="grow"><b>@{s.handle} {s.title ? `· ${s.title}` : ''}</b><span>{s.taken} ok · {s.skipped} skip · {s.last_run?.slice(0, 16)} {s.error ? `· ${s.error.slice(0, 80)}` : ''}</span></div>
              <button className={`toggle ${s.active ? 'on' : ''}`} onClick={async () => { await api(`/api/admin/sources/${s.id}`, { method: 'PATCH' }); load() }}><i /></button>
            </div>
          ))}
        </div>
        <div className="pcard">
          <h3 className="ph">Runs</h3>
          {d.runs.map((r, i) => <div className="prow" key={i}><div className="grow"><b>{r.job} · {r.started.slice(5, 16)}</b><span>{r.finished ? 'ok' : '…'} {r.error ? r.error.slice(-160) : ''}</span></div></div>)}
        </div>
      </div>
    </div>
  )
}

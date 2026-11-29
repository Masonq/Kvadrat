import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  IconBell, IconBrandTelegram, IconChevronRight, IconHeart, IconHelp, IconHistory, IconLogout, IconSettings, IconShieldLock, IconTrash, IconUser, IconHandFinger, IconBuildingEstate, IconRosette, IconUserEdit, IconPlus, IconTrendingDown } from '@tabler/icons-react'
import { api, emptyFilters, filtersToQuery, queryToFilters, type City, type Filters } from '../api'
import { useStore } from '../store'
import { resetTours } from '../components/Onboarding'
import { Seg, Toggle } from '../components/ui'
import { LangSwitch } from '../components/Chrome'
import { fmt } from '../i18n'
import { roomsShort } from '../format'
import { isTg } from '../tg'
import { useT2 } from '../i18n2'
import { ProfileEditSheet } from '../components/Auth'

interface Saved { id: number; name: string; filters: any; active: boolean; sent: number; new_24h: number | null }

function histLabel(qs: string, t: any) {
  const { f } = queryToFilters(qs)
  const parts = [t[`deal_${f.deal}`], f.city === 'beograd' ? t.city_beograd : t.city_novi_sad]
  if (f.districts.length) parts.push(f.districts.slice(0, 2).join(', ') + (f.districts.length > 2 ? '…' : ''))
  if (f.rooms.length) parts.push(f.rooms.map((r: number) => roomsShort(r, t)).join('/'))
  if (f.price_max) parts.push(`≤ €${f.price_max}`)
  if (f.q) parts.push(`“${f.q}”`)
  return parts.join(' · ')
}

export default function Profile() {
  const { t, user, askLogin, logout, favs, city, setCity } = useStore()
  const t2 = useT2()
  const [edit, setEdit] = useState(false)
  const [alerts, setAlerts] = useState(true)
  useEffect(() => { if (user) api<{ price_alerts: boolean }>('/api/profile').then((p) => setAlerts(p.price_alerts !== false)).catch(() => {}) }, [user])
  const nav = useNavigate()
  const [searches, setSearches] = useState<Saved[] | null>(null)
  const [hist, setHist] = useState<string[]>([])
  const [tab, setTab] = useState<'profile' | 'history' | 'help'>('profile')

  useEffect(() => {
    try { setHist(JSON.parse(localStorage.getItem('kv_hist') || '[]')) } catch { /* */ }
  }, [])
  useEffect(() => {
    if (user) api<{ items: Saved[] }>('/api/searches').then((r) => setSearches(r.items)).catch(() => setSearches([]))
  }, [user])

  const toggle = async (s: Saved) => {
    setSearches((x) => x!.map((y) => (y.id === s.id ? { ...y, active: !y.active } : y)))
    await api(`/api/searches/${s.id}`, { method: 'PATCH', body: { active: !s.active } }).catch(() => {})
  }
  const del = async (s: Saved) => {
    setSearches((x) => x!.filter((y) => y.id !== s.id))
    await api(`/api/searches/${s.id}`, { method: 'DELETE' }).catch(() => {})
  }
  const allOn = !!searches?.length && searches.every((s) => s.active)
  const setAll = async (on: boolean) => {
    if (!searches) return
    setSearches(searches.map((s) => ({ ...s, active: on })))
    await Promise.all(searches.map((s) => api(`/api/searches/${s.id}`, { method: 'PATCH', body: { active: on } }).catch(() => {})))
  }

  const name = user?.name || user?.username || ''
  const Avatar = <span className="avatar lg">{user?.avatar ? <img src={user.avatar} alt="" /> : user ? name.slice(0, 1).toUpperCase() : <IconUser size={34} />}</span>

  const Login = (
    <div className="pcard" style={{ textAlign: 'center', padding: '32px 22px' }}>
      <span className="ic-box"><IconBrandTelegram size={34} /></span>
      <h3 style={{ fontSize: 22, letterSpacing: '-0.02em', marginTop: 16 }}>{t.login}</h3>
      <p className="muted" style={{ margin: '8px auto 22px', maxWidth: 360, lineHeight: 1.5 }}>{t2.login_cta_s}</p>
      <button className="btn btn-accent" style={{ height: 52, padding: '0 26px' }} onClick={() => askLogin()}>
        <IconBrandTelegram size={20} />{t2.login_btn}
      </button>
    </div>
  )

  const row = (to: string, Ic: typeof IconUser, title: string, sub: string, extra?: ReactNode) => (
    <Link to={to} className="prow">
      <Ic size={22} />
      <div className="grow"><b>{title}</b><span>{sub}</span></div>
      {extra}
      <IconChevronRight size={18} className="dim" />
    </Link>
  )
  const Listings = (
    <>
      <h3 className="ph">{t2.listings_h}</h3>
      <div className="pcard">
        {row('/post', IconPlus, t2.post, t2.my_empty_s)}
        {row('/my', IconBuildingEstate, t2.my, t2.my_s)}
        {row('/partner', IconRosette, t2.partner, t2.partner_s, user?.partner ? <span className="badge-partner">{t2.partner_badge}</span> : null)}
        <button className="prow prow-btn" onClick={() => setEdit(true)}>
          <IconUserEdit size={22} />
          <div className="grow"><b>{t2.edit_profile}</b><span>{t2.edit_s}</span></div>
          <IconChevronRight size={18} className="dim" />
        </button>
      </div>
    </>
  )

  const History = (
    <div className="pcard">
      {hist.length === 0 && <p className="muted" style={{ fontSize: 14 }}>{t.history_empty}</p>}
      {hist.map((qs) => (
        <Link key={qs} to={`/search?${qs}`} className="prow">
          <IconHistory size={20} className="dim" />
          <div className="grow"><b className="ss-name">{histLabel(qs, t)}</b></div>
          <IconChevronRight size={18} className="dim" />
        </Link>
      ))}
    </div>
  )

  const Help = (
    <div className="pcard">
      <button className="prow prow-btn" onClick={() => { resetTours(); nav('/') }}>
        <IconHandFinger size={20} className="dim" />
        <div className="grow"><b>{t.replay_tour}</b><span>{t.replay_tour_sub}</span></div>
        <IconChevronRight size={18} className="dim" />
      </button>
      {t.faq.map(([q, a]) => <div key={q} className="prow" style={{ display: 'block' }}><b>{q}</b><span style={{ lineHeight: 1.5 }}>{a}</span></div>)}
    </div>
  )

  const Main = (
    <>
      <div className="pcard" style={{ display: 'flex', alignItems: 'center', gap: 18, padding: 20 }}>
        {Avatar}
        <div style={{ minWidth: 0 }}>
          <h2 style={{ fontSize: 24, letterSpacing: '-0.03em' }}>{user ? name : t.profile}</h2>
          {user?.username && <p className="muted" style={{ marginTop: 4 }}>@{user.username}</p>}
          {user?.partner && <span className="badge-partner" style={{ marginTop: 8 }}>{t2.partner_badge}</span>}
        </div>
      </div>

      {!user && <div style={{ marginTop: 18 }}>{Login}</div>}

      {user && (
        <>
          {Listings}
          <h3 className="ph">{t.notifications}</h3>
          <div className="pcard">
            <div className="prow">
              <IconBell size={22} />
              <div className="grow"><b>{t.notifications}</b><span>{t.notif_sub}</span></div>
              <Toggle on={allOn} onChange={setAll} label={t.notifications} />
            </div>
            <div className="prow">
              <IconTrendingDown size={22} />
              <div className="grow"><b>{t2.alerts}</b><span>{t2.alerts_s}</span></div>
              <Toggle on={alerts} onChange={(v) => { setAlerts(v); api('/api/profile', { body: { price_alerts: v } }).catch(() => {}) }} label={t2.alerts} />
            </div>
          </div>

          <h3 className="ph">{t.my_searches}</h3>
          <div className="pcard">
            {searches?.length === 0 && (
              <div className="prow"><div className="grow"><b>{t.no_searches}</b><span>{t.no_searches_sub}</span></div>
                <Link className="btn btn-primary btn-sm" to="/search">{t.search}</Link></div>
            )}
            {searches?.map((s) => {
              return (
                <div key={s.id} className="prow">
                  <div className="grow" style={{ cursor: 'pointer' }} onClick={() => nav(`/search?${filtersToQuery({ ...emptyFilters(), ...(s.filters as Filters) })}`)}>
                    <b className="ss-name">{s.name}</b>
                    <span className="tnum">{[s.new_24h != null ? fmt(t.new_24, s.new_24h) : null, fmt(t.sent_n, s.sent)].filter(Boolean).join(' · ')}</span>
                  </div>
                  <Toggle on={s.active} onChange={() => toggle(s)} label={t.notifications} />
                  <button className="icon-btn" style={{ width: 36, height: 36 }} onClick={() => del(s)} aria-label={t.delete}><IconTrash size={16} /></button>
                </div>
              )
            })}
          </div>
        </>
      )}

      <h3 className="ph">{t.settings}</h3>
      <div className="pcard">
        <div className="prow"><div className="grow"><b>{t.language}</b></div><LangSwitch /></div>
        <div className="prow"><div className="grow"><b>{t.default_city}</b></div>
          <Seg id="pcity" value={city} onChange={(c: City) => setCity(c)} options={[{ v: 'beograd', label: t.city_beograd }, { v: 'novi-sad', label: t.city_novi_sad }]} />
        </div>
      </div>

      <div className="desk-hide">
        <h3 className="ph">{t.history}</h3>
        {History}
        <h3 className="ph">{t.help}</h3>
        {Help}
      </div>

      {user?.admin && <Link className="btn btn-ghost" style={{ marginTop: 24 }} to="/admin"><IconShieldLock size={18} />{t.admin}</Link>}
      {user && !isTg() && <button className="btn btn-ghost desk-hide" style={{ marginTop: 24, width: '100%' }} onClick={logout}><IconLogout size={18} />{t.logout}</button>}
    </>
  )

  return (
    <div className="page profile">
      <nav className="pmenu">
        <button className={tab === 'profile' ? 'on' : ''} onClick={() => setTab('profile')}><IconUser size={20} />{t.profile}</button>
        <Link to="/favorites"><IconHeart size={20} />{t.favorites}<span className="dim tnum" style={{ marginLeft: 'auto' }}>{favs.size || ''}</span></Link>
        <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}><IconHistory size={20} />{t.history}</button>
        <button onClick={() => setTab('profile')}><IconBell size={20} />{t.notifications}</button>
        <button onClick={() => setTab('profile')}><IconSettings size={20} />{t.settings}</button>
        <button className={tab === 'help' ? 'on' : ''} onClick={() => setTab('help')}><IconHelp size={20} />{t.help}</button>
        <span className="spacer" />
        {user && <button onClick={logout} className="dim"><IconLogout size={20} />{t.logout}</button>}
      </nav>
      <main className="pmain">
        <span className="mob-hide">{tab === 'history' ? History : tab === 'help' ? Help : null}</span>
        {(tab === 'profile' || window.innerWidth <= 860) && Main}
      </main>
      {user && <ProfileEditSheet open={edit} onClose={() => setEdit(false)} />}
    </div>
  )
}

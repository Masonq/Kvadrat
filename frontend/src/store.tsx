import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, hasToken, setToken, whenExpired, type User } from './api'
import { hit, pushOff, pushSub, sendSub } from './device'
import { lang } from './i18n'
import { errText, money, readLS, writeLS, type Cur } from './lib'

interface Ctx {
  user: User | null; ready: boolean; bot: string; mail: boolean; favs: Set<number>; synced: boolean; badges: { chats: number; notices: number }
  signIn: (token: string, u: User) => Promise<void>; signOut: () => Promise<void>; setUser: (u: User | null) => void
  cur: Cur; setCur: (c: Cur) => void
  toggleFav: (id: number) => void; toast: (t: string) => void; refreshBadges: () => void
  /** Runs f for a signed-in person, sends everybody else to the login page and back. */
  need: (f: () => void) => void
}
const C = createContext<Ctx>(null!)
export const useStore = () => useContext(C)

export function Store({ children }: { children: ReactNode }) {
  const nav = useNavigate()
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!hasToken())
  const [bot, setBot] = useState('')
  const [mail, setMail] = useState(false)
  const [favs, setFavs] = useState(() => new Set(readLS<number[]>('kvart_favs', [])))
  const [badges, setBadges] = useState({ chats: 0, notices: 0 })
  const [msg, setMsg] = useState('')
  const [cur, keepCur] = useState<Cur>(() => (money.cur = readLS<Cur>('kvart_cur', 'eur') === 'rsd' ? 'rsd' : 'eur'))
  const [, rated] = useState(() => (money.rate = readLS('kvart_rate', money.rate)))
  const [synced, setSynced] = useState(!hasToken())      // the account's favourites have reached this device
  const timer = useRef(0)

  const toast = useCallback((t: string) => { setMsg(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setMsg(''), 3200) }, [])
  const keep = useCallback((s: Set<number>) => { setFavs(s); writeLS('kvart_favs', [...s]) }, [])
  const refreshBadges = useCallback(() => { if (hasToken()) api('/api/badges').then(setBadges).catch(() => {}) }, [])
  const syncFavs = useCallback(async () => {
    const r = await api<{ ids: number[] }>('/api/favorites/sync', { body: { ids: readLS<number[]>('kvart_favs', []) } })
    keep(new Set(r.ids))
  }, [keep])

  useEffect(() => {
    whenExpired(() => { setUser(null); setBadges({ chats: 0, notices: 0 }); toast('Сессия истекла. Войдите снова') })
    api('/api/me').then((r) => {
      setBot(r.bot || ''); setMail(!!r.mail); setUser(r.user)
      if (r.rate > 0) { money.rate = r.rate; writeLS('kvart_rate', r.rate); rated(r.rate) }
      if (r.user && r.user.lang !== lang) api('/api/me', { body: { lang } }).catch(() => {})      // letters and notices in the same language
      if (r.user) { syncFavs().catch(() => {}).finally(() => setSynced(true)); pushSub().then((s) => { if (s) return sendSub(s) }).catch(() => {}) } else { setToken(null); setSynced(true) }
    }).catch(() => setSynced(true)).finally(() => setReady(true))
    hit('open')
  }, [syncFavs, toast])

  useEffect(() => {
    if (!user) return
    refreshBadges()
    const i = setInterval(() => document.visibilityState === 'visible' && refreshBadges(), 20000)
    return () => clearInterval(i)
  }, [user, refreshBadges])

  const v = useMemo<Ctx>(() => ({
    user, ready, bot, mail, favs, synced, badges, cur, setUser,
    setCur: (c) => { money.cur = c; writeLS('kvart_cur', c); keepCur(c) },
    toast, refreshBadges,
    signIn: async (t, u) => { setToken(t); setUser(u); await syncFavs().catch(() => {}) },
    signOut: async () => { await pushOff(); await api('/api/logout', { method: 'POST' }).catch(() => {}); setToken(null); setUser(null); keep(new Set()); setBadges({ chats: 0, notices: 0 }) },
    toggleFav: (id) => {
      const s = new Set(favs)
      const on = !s.has(id)
      if (on) s.add(id); else s.delete(id)
      keep(s)
      if (user) api(`/api/favorites/${id}`, { method: on ? 'POST' : 'DELETE' }).catch((e) => { keep(new Set(favs)); toast(errText(e)) })
    },
    need: (f) => { if (user) f(); else nav('/login', { state: { back: location.pathname + location.search } }) },
  }), [user, ready, bot, mail, favs, synced, badges, cur, toast, refreshBadges, keep, syncFavs, nav])

  return <C.Provider value={v}>{children}<div className={`toast ${msg ? 'on' : ''}`} role="status">{msg}</div></C.Provider>
}

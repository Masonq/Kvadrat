import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, hasToken, setToken, whenExpired, type User } from './api'
import { errText, readLS, writeLS } from './lib'

interface Ctx {
  user: User | null; ready: boolean; bot: string; favs: Set<number>; badges: { chats: number; notices: number }
  signIn: (token: string, u: User) => Promise<void>; signOut: () => Promise<void>; setUser: (u: User | null) => void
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
  const [favs, setFavs] = useState(() => new Set(readLS<number[]>('kvart_favs', [])))
  const [badges, setBadges] = useState({ chats: 0, notices: 0 })
  const [msg, setMsg] = useState('')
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
      setBot(r.bot || ''); setUser(r.user)
      if (r.user) syncFavs().catch(() => {}); else setToken(null)
    }).catch(() => {}).finally(() => setReady(true))
  }, [syncFavs, toast])

  useEffect(() => {
    if (!user) return
    refreshBadges()
    const i = setInterval(() => document.visibilityState === 'visible' && refreshBadges(), 20000)
    return () => clearInterval(i)
  }, [user, refreshBadges])

  const v = useMemo<Ctx>(() => ({
    user, ready, bot, favs, badges, setUser, toast, refreshBadges,
    signIn: async (t, u) => { setToken(t); setUser(u); await syncFavs().catch(() => {}) },
    signOut: async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); setToken(null); setUser(null); keep(new Set()); setBadges({ chats: 0, notices: 0 }) },
    toggleFav: (id) => {
      const s = new Set(favs)
      const on = !s.has(id)
      if (on) s.add(id); else s.delete(id)
      keep(s)
      if (user) api(`/api/favorites/${id}`, { method: on ? 'POST' : 'DELETE' }).catch((e) => { keep(new Set(favs)); toast(errText(e)) })
    },
    need: (f) => { if (user) f(); else nav('/login', { state: { back: location.pathname + location.search } }) },
  }), [user, ready, bot, favs, badges, toast, refreshBadges, keep, syncFavs, nav])

  return <C.Provider value={v}>{children}<div className={`toast ${msg ? 'on' : ''}`} role="status">{msg}</div></C.Provider>
}

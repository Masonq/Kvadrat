import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { openExternal } from './tg'
import { api, setToken, hasToken, type City, type User } from './api'
import { DICTS, detectLang, type Dict, type Lang } from './i18n'
import { tg, isTg } from './tg'

interface Store {
  lang: Lang
  t: Dict
  setLang: (l: Lang) => void
  user: User | null
  bot: string
  ready: boolean
  login: () => Promise<void>
  askLogin: (then?: () => void) => void
  loginOpen: boolean
  closeLogin: () => void
  refreshMe: () => Promise<void>
  loginPending: boolean
  logout: () => void
  favs: Set<number>
  toggleFav: (id: number) => void
  city: City
  setCity: (c: City) => void
  toast: (s: string) => void
  toastMsg: string | null
}

const Ctx = createContext<Store>(null as unknown as Store)
export const useStore = () => useContext(Ctx)

function readFavs(): number[] {
  try { return JSON.parse(localStorage.getItem('kv_favs') || '[]') } catch { return [] }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang())
  const [user, setUser] = useState<User | null>(null)
  const [bot, setBot] = useState('')
  const [ready, setReady] = useState(false)
  const [loginPending, setLoginPending] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const afterLoginCb = useRef<(() => void) | null>(null)
  const [favs, setFavs] = useState<Set<number>>(new Set(readFavs()))
  const [city, setCityState] = useState<City>(() => (localStorage.getItem('kv_city') as City) || 'beograd')
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const toastTimer = useRef<number>(0)
  const poll = useRef<number>(0)

  const toast = useCallback((s: string) => {
    setToastMsg(s)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2400)
  }, [])

  const persistFavs = (s: Set<number>) => {
    try { localStorage.setItem('kv_favs', JSON.stringify([...s])) } catch { /* */ }
  }

  const afterLogin = useCallback(async (u: User) => {
    setUser(u)
    // referral captured from ?ref= on first visit
    try {
      const ref = localStorage.getItem('kv_ref')
      if (ref) { localStorage.removeItem('kv_ref'); api('/api/profile', { body: { ref } }).catch(() => {}) }
    } catch { /* */ }
    setLoginOpen(false)
    const cb = afterLoginCb.current
    afterLoginCb.current = null
    if (cb) setTimeout(cb, 300)
    try {
      const r = await api<{ ids: number[] }>('/api/favorites/sync', { body: { ids: [...readFavs()] } })
      const s = new Set(r.ids)
      setFavs(s)
      persistFavs(s)
    } catch { /* */ }
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
    try { localStorage.setItem('kv_lang', lang) } catch { /* */ }
  }, [lang])

  useEffect(() => {
    (async () => {
      try {
        if (isTg() && tg()?.initData) {
          const r = await api<{ token: string; user: User }>('/api/auth/tg', { body: { init_data: tg()!.initData } })
          setToken(r.token)
          await afterLogin(r.user)
          setBot(r.user.bot)
        } else {
          const r = await api<{ user: User | null; bot: string }>('/api/me')
          setBot(r.bot)
          if (r.user) await afterLogin(r.user)
          else if (hasToken()) setToken(null)
        }
      } catch { /* offline */ }
      setReady(true)
    })()
  }, [afterLogin])

  const login = useCallback(async () => {
    // open the tab inside the tap (iOS blocks popups opened after an await), then point it at the bot
    const w = isTg() ? null : window.open('about:blank', '_blank')
    const r = await api<{ code: string; url: string | null }>('/api/auth/start', { method: 'POST' })
    if (!r.url) { w?.close(); toast(DICTS[lang].bot_missing); return }
    if (isTg()) openExternal(r.url)
    else if (w) w.location.href = r.url
    else window.location.href = r.url
    setLoginPending(true)
    clearInterval(poll.current)
    const started = Date.now()
    poll.current = window.setInterval(async () => {
      if (Date.now() - started > 10 * 60 * 1000) { clearInterval(poll.current); setLoginPending(false); return }
      try {
        const p = await api<{ pending?: boolean; token?: string; user?: User }>(`/api/auth/poll?code=${r.code}`)
        if (p.token && p.user) {
          clearInterval(poll.current)
          setToken(p.token)
          setLoginPending(false)
          await afterLogin(p.user)
        }
      } catch { clearInterval(poll.current); setLoginPending(false) }
    }, 2000)
  }, [afterLogin, lang, toast])

  const askLogin = useCallback((then?: () => void) => {
    afterLoginCb.current = then || null
    setLoginOpen(true)
  }, [])
  const closeLogin = useCallback(() => { setLoginOpen(false); afterLoginCb.current = null }, [])
  const refreshMe = useCallback(async () => {
    try { const r = await api<{ user: User | null }>('/api/me'); if (r.user) setUser(r.user) } catch { /* */ }
  }, [])

  const logout = useCallback(() => {
    api('/api/logout', { method: 'POST' }).catch(() => {})
    setToken(null)
    setUser(null)
  }, [])

  const toggleFav = useCallback((id: number) => {
    setFavs((prev) => {
      const s = new Set(prev)
      const on = !s.has(id)
      on ? s.add(id) : s.delete(id)
      persistFavs(s)
      if (user) api(`/api/favorites/${id}`, { method: on ? 'POST' : 'DELETE' }).catch(() => {})
      tg()?.HapticFeedback?.impactOccurred?.('light')
      return s
    })
  }, [user])

  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    if (user) api('/api/me', { body: { lang: l } }).catch(() => {})
  }, [user])

  const setCity = useCallback((c: City) => {
    setCityState(c)
    try { localStorage.setItem('kv_city', c) } catch { /* */ }
  }, [])

  const value = useMemo<Store>(() => ({
    lang, t: DICTS[lang], setLang, user, bot, ready, login, loginPending, logout, favs, toggleFav, city, setCity, toast, toastMsg,
    askLogin, loginOpen, closeLogin, refreshMe,
  }), [lang, setLang, user, bot, ready, login, loginPending, logout, favs, toggleFav, city, setCity, toast, toastMsg, askLogin, loginOpen, closeLogin, refreshMe])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
